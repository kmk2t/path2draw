//! That the path data is that of the JavaScript is checked in `check-wasm-tools.mjs`. Here is what
//! an app without JavaScript relies on.

use path2draw::geometry::fit::point;
use path2draw::scene::value::{Key, Object, Text, Value};
use path2draw::tools::points::{Handles, ellipse_data, lines_data, nearest_on, round_rect_data};

fn path(d: &str) -> Object {
    let property = |name: &str, value: &str| {
        let text = Value::Text(Text::from(value));
        (Key::new(name.as_bytes()), text)
    };
    Object::new([property("type", "path"), property("d", d)].into())
}

fn handles(d: &str) -> Handles {
    Handles::of(&path(d), 1.0).unwrap()
}

#[test]
fn a_box_stays_a_box_when_a_corner_is_dragged() {
    let data = lines_data(&[0.0, 0.0, 100.0, 0.0, 100.0, 50.0, 0.0, 50.0], true);
    let handles = handles(&data);
    // Four corners and the middle of four sides
    assert_eq!(handles.spots.len(), 8);
    let moved = handles.moved(2, point(10.0, 20.0)).unwrap();
    assert_eq!(moved, "M0 0L110 0L110 70L0 70Z");
    assert!(handles.single_line().is_none());
}

#[test]
fn a_rounded_box_has_a_handle_for_its_corners() {
    let handles = handles(&round_rect_data([0.0, 0.0, 100.0, 60.0], 20.0));
    let radius = handles.radius_at.unwrap();
    let moved = handles.moved(radius, point(-10.0, -10.0)).unwrap();
    assert_eq!(moved, round_rect_data([0.0, 0.0, 100.0, 60.0], 10.0));
}

#[test]
fn an_ellipse_stays_one() {
    let handles = handles(&ellipse_data([0.0, 0.0, 100.0, 60.0]));
    let moved = handles.moved(0, point(10.0, 10.0)).unwrap();
    assert_eq!(moved, ellipse_data([10.0, 10.0, 100.0, 60.0]));
}

#[test]
fn a_point_of_a_line_is_added_moved_and_removed() {
    let line = "M0 0l10 0l10 10";
    let added = handles(line).with_point(0, 0.5).unwrap();
    assert_eq!(added, "M0 0l5 0l5 0l10 10");
    assert_eq!(handles(&added).without(1).unwrap(), line);
    let moved = handles(line).moved(1, point(0.0, 5.0)).unwrap();
    assert_eq!(moved, "M0 0l10 5l10 5");
}

#[test]
fn the_curve_beside_turns_along() {
    let handles = handles("M0 0C0 10 10 20 20 20C30 20 40 10 40 0");
    let still = point(0.0, 0.0);
    let turned = handles.with_controls(0, [still, point(0.0, -10.0)]);
    let turned = turned.unwrap();
    let after = turned.split('c').nth(2).unwrap();
    let down: f64 = after.split(' ').nth(1).unwrap().parse().unwrap();
    assert!(down > 0.0, "{turned}");
}

#[test]
fn what_has_no_points_gives_none() {
    assert!(Handles::of(&path("M0 0A5 9 0 0 1 10 0"), 1.0).is_none());
    assert!(handles("M0 0L9 0").moved(7, point(1.0, 1.0)).is_none());
    assert!(handles("M0 0L9 0").with_point(7, 0.5).is_none());
}

#[test]
fn the_nearest_point_of_a_curve() {
    let line = [0.0, 1.0, 2.0, 3.0].map(|x| point(x * 10.0, 0.0));
    let (along, away) = nearest_on(&line, point(15.0, 4.0));
    assert!((along - 0.5).abs() < 1e-6 && (away - 4.0).abs() < 1e-6);
}
