use crate::stroke;
use geometry::path;

const PATHS: &str = include_str!("../../cases/paths.txt");
const ARCS: &str = include_str!("../../cases/arcs.txt");
const PENS: &str = include_str!("../../cases/pens.txt");
const MOST_APART: f64 = 0.001;

fn numbers(text: &str) -> Vec<f64> {
    text.split(' ')
        .filter(|n| !n.is_empty())
        .map(|n| n.parse().unwrap())
        .collect()
}

fn check(lines: &str, most_apart: f64) {
    for line in lines.lines() {
        let [d, matrix, precision, moved, sides, written] =
            line.split('\t').collect::<Vec<_>>()[..]
        else {
            panic!("not a case: {line}");
        };
        let (read, fault) = path::parse(d.as_bytes());
        assert!(fault.is_none(), "{d}");
        let precision = precision.parse().unwrap();
        assert_eq!(text(path::serialize(&read.list, precision)), written, "{d}");
        let list = path::transform(&read.list, &numbers(matrix));
        assert_eq!(text(path::serialize(&list, 2)), moved, "{d}");
        let ours = path::bounds(&list).map_or(Vec::new(), |sides| sides.to_vec());
        let theirs = numbers(sides);
        assert_eq!(ours.len(), theirs.len(), "{d}");
        for (a, b) in ours.iter().zip(&theirs) {
            assert!((a - b).abs() <= most_apart, "{ours:?}, not {theirs:?}: {d}");
        }
    }
}

fn text(bytes: Vec<u8>) -> String {
    String::from_utf8(bytes).unwrap()
}

#[test]
fn paths_and_boxes_are_the_same_as_in_webassembly() {
    check(PATHS, 0.0);
}

#[test]
fn paths_with_arcs_are_the_same_and_their_boxes_nearly() {
    check(ARCS, MOST_APART);
}

#[test]
fn pen_lines_are_the_same_as_in_webassembly() {
    for line in PENS.lines() {
        let [tolerance, points, d] = line.split('\t').collect::<Vec<_>>()[..] else {
            panic!("not a case: {line}");
        };
        let fitted = stroke::fitted(&numbers(points), tolerance.parse().unwrap());
        assert_eq!(text(fitted), d);
    }
}
