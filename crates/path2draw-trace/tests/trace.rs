//! How an app uses the crate. That the shapes are right is checked with the JavaScript, in
//! `check-wasm-trace.mjs` and in the tests of `packages/path2draw/src/trace/`.

use path2draw_trace::trace::{Method, Options, cut_out, trace};

const OPTIONS: Options = Options {
    method: Method::Areas,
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
    assert!(shapes == begin().finish());

    let mut left = begin();
    assert!(left.step().is_none());
}

/// A red line of 6 pixels from (20, 47) to (140, 53), on paper that gets darker to the right
fn line() -> Vec<u8> {
    let color = |at: usize| {
        let (x, y) = (at % 160, at / 160);
        let is_ink = (20..140).contains(&x) && (47..53).contains(&y);
        let paper = 240 - (x / 8) as u8;
        if is_ink {
            [200, 40, 40, 255]
        } else {
            [paper, paper, paper, 255]
        }
    };
    (0..160 * 100).flat_map(color).collect()
}

#[test]
fn a_line_has_the_width_it_was_drawn_with() {
    let options = Options {
        method: Method::Lineart,
        colors: 6,
        ..OPTIONS
    };
    let shapes = trace(line(), 160, 100, options).unwrap().finish();
    assert_eq!(shapes.len(), 1);
    let width = shapes[0].line_width.unwrap();
    assert!((4.0..7.0).contains(&width), "{width}");
}

#[test]
fn a_cutout_has_its_place_and_no_paper() {
    let cutouts = cut_out(line(), 160, 100).unwrap().finish();
    assert_eq!(cutouts.len(), 1);
    let (left, top) = (cutouts[0].left, cutouts[0].top);
    let pixels = &cutouts[0].pixels;
    assert!((15..=20).contains(&left) && (42..=47).contains(&top));
    assert_eq!(pixels.data.len(), pixels.width * pixels.height * 4);
    let middle = (pixels.height / 2 * pixels.width + pixels.width / 2) * 4;
    assert_eq!((pixels.data[3], pixels.data[middle + 3]), (0, 255));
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
