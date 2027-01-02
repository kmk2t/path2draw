//! How an app uses the crate. That the shapes are right is checked with the JavaScript, in
//! `check-wasm-trace.mjs` and in the tests of `packages/path2draw/src/trace/`.

use path2draw_trace::trace::{Options, trace};

const OPTIONS: Options = Options {
    is_photo: false,
    colors: 2,
    detail: 0.5,
    scale: 1.0,
};

/// A dark blue square from (20, 10) to (50, 40) on white paper of 80 x 60
fn square() -> Vec<u8> {
    let color = |at: usize| {
        let (x, y) = (at % 80, at / 80);
        let is_ink = (20..50).contains(&x) && (10..40).contains(&y);
        if is_ink { [20, 30, 90, 255] } else { [255; 4] }
    };
    (0..80 * 60).flat_map(color).collect()
}

#[test]
fn a_square_is_one_closed_path_in_its_color() {
    let shapes = trace(square(), 80, 60, OPTIONS).unwrap().finish();
    assert_eq!(shapes.len(), 1);
    assert_eq!(shapes[0].color, [20, 30, 90]);
    assert_eq!(shapes[0].line_width, None);
    let d = &shapes[0].d;
    assert!(d.starts_with("M20 10") && d.ends_with('z'), "{d}");
}

#[test]
fn work_in_parts_gives_the_same_and_can_be_left_halfway() {
    let begin = || trace(square(), 80, 60, OPTIONS).unwrap();
    let mut task = begin();
    let mut steps = 1;
    let shapes = loop {
        match task.step() {
            Some(shapes) => break shapes,
            None => steps += 1,
        }
    };
    assert!(steps > 60, "It may stop after each row: {steps}");
    assert_eq!(shapes, begin().finish());

    let mut left = begin();
    assert!(left.step().is_none());
}

#[test]
fn what_is_no_picture_is_refused() {
    assert!(trace(square(), 80, 61, OPTIONS).is_none());
    assert!(trace(Vec::new(), 0, 0, OPTIONS).is_none());
    assert!(trace(square(), usize::MAX, 2, OPTIONS).is_none());
    for colors in [0, 1, 17] {
        let options = Options { colors, ..OPTIONS };
        assert!(trace(square(), 80, 60, options).is_none());
    }
}
