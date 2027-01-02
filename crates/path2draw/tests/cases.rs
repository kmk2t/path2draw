//! The same answers as the JavaScript of v0.0.40. `packages/path2draw/scripts/rust-cases.mjs` wrote
//! the files. `PATH2DRAW_CASES` names another folder of them, for a run with many more.

use path2draw::geometry::{num, path, pen};
use path2draw::scene::json;
use std::{env, fs};

/// `cos` and `sin` can differ in the last bit between two browsers, and do from here. The center of
/// an arc whose radii only just reach takes the square root of that difference
const MOST_APART: f64 = 1e-3;

fn each_case<const N: usize>(name: &str, mut check: impl FnMut([&str; N])) {
    let folder = env::var("PATH2DRAW_CASES")
        .unwrap_or_else(|_| concat!(env!("CARGO_MANIFEST_DIR"), "/tests/cases").into());
    let text = fs::read_to_string(format!("{folder}/{name}")).unwrap();
    for line in text.lines() {
        let fields: Vec<&str> = line.split('\t').collect();
        check(fields.try_into().unwrap());
    }
}

fn numbers(text: &str) -> Vec<f64> {
    text.split_whitespace()
        .map(|n| n.parse().unwrap())
        .collect()
}

fn from_bits(text: &str) -> f64 {
    f64::from_bits(u64::from_str_radix(text, 16).unwrap())
}

fn check_paths(name: &str, most_apart: f64) {
    each_case(name, |[d, matrix, precision, moved, sides, written]| {
        let (read, fault) = path::parse(d.as_bytes());
        assert!(fault.is_none(), "{d}");
        assert_eq!(
            path::serialize(&read.list, precision.parse().unwrap()),
            written,
            "{d}"
        );
        let matrix = numbers(matrix).try_into().unwrap();
        let list = path::transform(&read.list, &matrix);
        assert_eq!(path::serialize(&list, 2), moved, "{d}");
        let ours = path::bounds(&list).map_or(Vec::new(), |sides| sides.to_vec());
        let theirs = numbers(sides);
        assert_eq!(ours.len(), theirs.len(), "{d}");
        for (a, b) in ours.iter().zip(&theirs) {
            assert!((a - b).abs() <= most_apart, "{ours:?}, not {theirs:?}: {d}");
        }
    });
}

#[test]
fn paths_and_their_boxes() {
    check_paths("paths.txt", 0.0);
}

#[test]
fn paths_with_arcs() {
    check_paths("arcs.txt", MOST_APART);
}

#[test]
fn faults_in_path_data() {
    each_case("faults.txt", |[d, code, index, before]| {
        let (read, fault) = path::parse(d.as_bytes());
        let fault = fault.map_or((0, 0), |fault| (fault.code, fault.index));
        let expected = (code.parse().unwrap(), index.parse().unwrap());
        assert_eq!(fault, expected, "{d}");
        assert_eq!(path::serialize(&read.list, 3), before, "{d}");
    });
}

#[test]
fn lines_of_the_pen() {
    each_case("pens.txt", |[tolerance, points, fitted, traced]| {
        let points = numbers(points);
        assert_eq!(pen::fitted(&points, tolerance.parse().unwrap()), fitted);
        let list = pen::trace(&points, &pen::Smoothing::default());
        assert_eq!(path::serialize_spaced(&list), traced);
    });
}

#[test]
fn numbers_as_javascript_writes_them() {
    each_case("written.txt", |[bits, precision, text]| {
        let n = from_bits(bits);
        let precision = precision.parse().unwrap();
        let mut out = Vec::new();
        num::write(&mut out, n, precision);
        assert_eq!(String::from_utf8(out).unwrap(), text, "{n:e}, {precision}");
        let rounded = num::round_to(n, precision);
        if n.is_finite() {
            assert_eq!(rounded, text.parse().unwrap(), "{n:e}, {precision}");
        }
    });
}

#[test]
fn numbers_as_javascript_reads_them() {
    each_case("read.txt", |[text, bits, length]| {
        let n = from_bits(bits);
        let expected = n.is_finite().then(|| (bits, length.parse().unwrap()));
        let read =
            num::read(text.as_bytes()).map(|(n, length)| (format!("{:x}", n.to_bits()), length));
        let read = read.as_ref().map(|(bits, length)| (bits.as_str(), *length));
        assert_eq!(read, expected, "{text}");
    });
}

#[test]
fn json_as_javascript_reads_and_writes_it() {
    each_case("json.txt", |[text, again]| {
        let ours = json::read(text).map_or(String::new(), |value| json::write(&value));
        assert_eq!(ours, again, "{text}");
    });
}
