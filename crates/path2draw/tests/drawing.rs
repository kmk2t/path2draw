use path2draw::{Drawing, Error};

const LINE: &str = r#"{ "d": "M0 0L50 50" }"#;

fn ids() -> impl FnMut() -> String + Send + 'static {
    let mut count = 0;
    move || {
        count += 1;
        format!("n{count}")
    }
}

fn empty() -> Drawing {
    Drawing::new(800.0, 600.0, ids()).unwrap()
}

fn with_lines(count: usize) -> Drawing {
    let mut drawing = empty();
    let list = vec![LINE; count].join(",");
    assert_eq!(drawing.update(&format!("[{list}]")).unwrap().len(), count);
    drawing
}

#[test]
fn a_saved_drawing_opens_as_it_was() {
    let mut drawing = empty();
    let text = r#"[{
        "d": "M0 0L10 10", "style": { "strokeStyle": "a \"b\" \ud83d\ude00 é" },
        "transform": [1, 0, 0, 1, 5, 0.5], "locked": true
    }]"#;
    drawing.update(text).unwrap();
    let saved = drawing.to_json();
    assert!(saved.contains(r#""strokeStyle":"a \"b\" 😀 é""#), "{saved}");
    assert!(saved.starts_with(r#"{"schema":2,"width":800,"height":600,"#));
    let opened = Drawing::open(&saved, ids()).unwrap();
    assert_eq!(opened.to_json(), saved);
    assert!(!opened.can_undo());
}

#[test]
fn a_drawing_without_an_end_stays_so() {
    let text = r#"{"schema":2,"infinite":true,"background":"white","shapes":{}}"#;
    let drawing = Drawing::open(text, ids()).unwrap();
    assert_eq!(drawing.to_json(), text);
}

#[test]
fn each_change_is_one_step() {
    let mut drawing = with_lines(2);
    let two = drawing.to_json();
    let moved =
        drawing.update(r#"[{ "id": "n1", "hidden": true }, { "id": "n2", "d": "M1 1L2 2" }]"#);
    if let Err(error) = &moved {
        panic!("{error}");
    }
    let changed = drawing.to_json();
    assert_ne!(changed, two);
    assert!(drawing.undo());
    assert_eq!(drawing.to_json(), two);
    assert!(drawing.redo());
    assert_eq!(drawing.to_json(), changed);
    assert!(!drawing.redo());
    assert!(drawing.undo() && drawing.undo() && !drawing.undo());
}

#[test]
fn groups_and_copies() {
    let mut drawing = with_lines(3);
    let group = drawing.group(&["n1", "n2"]).unwrap().unwrap();
    assert_eq!(drawing.group(&["n3"]).unwrap(), None);
    assert_eq!(drawing.duplicate(&[&group], [5.0, 0.0]).unwrap().len(), 2);
    assert_eq!(drawing.ungroup(&[&group]).unwrap(), [group]);
    assert_eq!(drawing.remove(&["n1", "gone"]).unwrap(), ["n1"]);
    assert!(!drawing.to_json().contains(r#""n1":"#));
}

#[test]
fn ids_that_are_there_are_passed_over() {
    let saved = with_lines(5).to_json();
    let mut drawing = Drawing::open(&saved, ids()).unwrap();
    assert_eq!(drawing.update(&format!("[{LINE}]")).unwrap(), ["n6"]);
    let mut stuck = Drawing::open(&saved, || "n1".into()).unwrap();
    let error = stuck.update(&format!("[{LINE}]")).unwrap_err();
    assert!(matches!(error, Error::Shape { .. }));
    assert_eq!(stuck.to_json(), saved);
}

#[test]
fn what_is_wrong_changes_nothing() {
    let mut drawing = with_lines(1);
    let before = drawing.to_json();
    for (text, reason) in [
        ("[{]", "not valid JSON at byte 2"),
        ("{}", "shapes: must be a list"),
        ("[{}]", "shapes[0]: a new shape needs a path data in `d`"),
        (
            r#"[{ "d": "M0 0L1 1" }, 1]"#,
            "shapes[1]: must be an object",
        ),
        (
            r#"[{ "d": "M0 0L1 1" }, {}]"#,
            "shapes[1]: a new shape needs a path data in `d`",
        ),
    ] {
        assert_eq!(drawing.update(text).unwrap_err().to_string(), reason);
        assert_eq!(drawing.to_json(), before);
    }
    let error = drawing.update(r#"[{ "id": "n1", "z": "!" }]"#);
    assert!(matches!(error, Err(Error::Invalid(issues)) if !issues.is_empty()));
    assert!(matches!(Drawing::open("{}", ids()), Err(Error::Invalid(_))));
    assert!(matches!(
        Drawing::new(0.0, 1.0, ids()),
        Err(Error::Invalid(_))
    ));
}

#[test]
fn lists_in_lists_have_an_end() {
    let deep = "[".repeat(1_000_000);
    assert!(matches!(
        Drawing::open(&deep, ids()),
        Err(Error::Json { at: 65 })
    ));
}
