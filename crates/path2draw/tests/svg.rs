//! That the SVGs are those of the JavaScript is checked in `check-wasm-svg.mjs`. Here is what an app
//! without JavaScript relies on.

use path2draw::paint::Painter;
use path2draw::scene::history::Store;
use path2draw::scene::value::{Key, Object, Text, Value};
use path2draw::svg::element::{Content, Element, escape};
use path2draw::svg::render::{Options, Theme};

fn object(properties: Vec<(&str, Value)>) -> Value {
    let properties = properties.into_iter();
    let properties = properties.map(|(name, value)| (Key::new(name.as_bytes()), value));
    Value::Object(Object::new(properties.collect()))
}

fn text(text: &str) -> Value {
    Value::Text(Text::from(text))
}

fn square(more: Vec<(&str, Value)>) -> Value {
    let mut all = vec![
        ("type", text("path")),
        ("id", text("a")),
        ("z", text("V")),
        ("d", text("M0 0H10V10H0Z")),
        ("style", object(vec![("fillStyle", text("black"))])),
    ];
    all.extend(more);
    object(all)
}

fn svg(shape: Value, options: Options) -> Result<Option<String>, f64> {
    let data = object(vec![
        ("schema", Value::Number(2.0)),
        ("width", Value::Number(40.0)),
        ("height", Value::Number(30.0)),
        ("shapes", object(vec![("a", shape)])),
    ]);
    svg_of(&data, options)
}

fn svg_of(data: &Value, options: Options) -> Result<Option<String>, f64> {
    let mut store = Store::new(data, 10).unwrap();
    let mut painter = Painter::default();
    painter.motions(&mut store, false);
    Ok(painter.svg(&options)?.map(|element| written(&element)))
}

fn at_rest() -> Options {
    Options {
        precision: 2,
        theme: None,
        has_background: true,
        plays: None,
    }
}

fn written(element: &Element) -> String {
    let word = |bytes: &[u8]| String::from_utf8(bytes.to_vec()).unwrap();
    let attributes = element.attributes.iter();
    let attributes = attributes.map(|(name, value)| format!(" {name}={}", word(value)));
    let attributes: String = attributes.collect();
    let content = match &element.content {
        Content::Text(text) => word(text),
        Content::Elements(all) => all.iter().map(written).collect(),
    };
    format!("<{}{attributes}>{content}</>", element.name)
}

#[test]
fn a_drawing_at_rest_is_its_shapes() {
    let svg = svg(square(vec![]), at_rest()).unwrap().unwrap();
    let path = "<path d=M0 0H10V10H0Z fill=black fill-rule=nonzero></>";
    assert_eq!(
        svg,
        format!("<svg width=40 height=30 viewBox=0 0 40 30>{path}</>")
    );
}

#[test]
fn the_other_theme_has_a_class_and_keeps_the_color_as_drawn() {
    let options = Options {
        theme: Some(Theme::Auto),
        ..at_rest()
    };
    let svg = svg(square(vec![]), options).unwrap().unwrap();
    assert!(svg.contains("(prefers-color-scheme:dark){.p2d-dark-fill-ffffff{fill:#ffffff}}"));
    assert!(svg.contains("fill=black fill-rule=nonzero class=p2d-dark-fill-ffffff"));
}

#[test]
fn a_drawing_plays_only_when_something_moves() {
    let plays = || Options {
        plays: Some(true),
        ..at_rest()
    };
    assert_eq!(svg(square(vec![]), plays()), Ok(None));
    let motion = object(vec![
        ("type", text("fade")),
        ("to", text("in")),
        ("duration", Value::Number(2.0)),
        ("easing", text("linear")),
    ]);
    let svg = svg(square(vec![("motion", motion)]), plays()).unwrap();
    let svg = svg.unwrap();
    assert!(
        svg.contains("<animate attributeName=opacity values=0;1"),
        "{svg}"
    );
    assert!(svg.contains("dur=2s repeatCount=indefinite"), "{svg}");
}

#[test]
fn a_number_that_is_not_finite_is_told() {
    // Each side is finite, but not the width between them
    let huge = Value::Numbers([3e307, 0.0, 0.0, 1.0, -1.5e308, 0.0].into());
    let data = object(vec![
        ("schema", Value::Number(2.0)),
        ("infinite", Value::Bool(true)),
        (
            "shapes",
            object(vec![("a", square(vec![("transform", huge)]))]),
        ),
    ]);
    assert_eq!(svg_of(&data, at_rest()), Err(f64::INFINITY));
}

#[test]
fn names_are_escaped_as_in_css() {
    for (name, escaped) in [
        ("a-b_1", "a-b_1"),
        ("1a", "\\31 a"),
        ("-1", "-\\31 "),
        ("-", "\\-"),
        ("--", "--"),
        ("a.b(c,d)", "a\\.b\\(c\\,d\\)"),
        ("\n\u{7f}あ", "\\a \\7f あ"),
    ] {
        assert_eq!(escape(name.as_bytes()), escaped.as_bytes());
    }
}
