//! The place of a shape among the others: its `z`, the digits after the point of a number between 0
//! and 1. Between any two there is always another one.

use alloc::vec::Vec;
use core::cmp::Ordering;

const DIGITS: &[u8; 62] = b"0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

const LONG: usize = size_of::<u64>();

/// Rows of bytes that are compared at once
fn rows(text: &[u8]) -> impl Iterator<Item = u64> {
    let (rows, _) = text.as_chunks::<LONG>();
    rows.iter().map(|row| u64::from_be_bytes(*row))
}

/// The rest of `text` after all the full rows of the last digit: many shapes that came one over the
/// other have a long one, and it is looked at for each of them
fn after_full(text: &[u8]) -> &[u8] {
    let full = rows(text).take_while(|row| *row == u64::from_be_bytes([b'z'; LONG]));
    &text[full.count() * LONG..]
}

/// As `a.cmp(b)`, and quick also where both begin with the same long row
pub fn compare(a: &[u8], b: &[u8]) -> Ordering {
    let same = rows(a).zip(rows(b));
    let same = same.take_while(|(a, b)| a == b).count() * LONG;
    a[same..].cmp(&b[same..])
}

/// Letters and digits, and no 0 at the end
pub fn is_z(text: &[u8]) -> bool {
    after_full(text).iter().all(u8::is_ascii_alphanumeric)
        && text.last().is_some_and(|last| *last != b'0')
}

fn digit(text: &[u8], at: usize) -> Option<usize> {
    let c = *text.get(at)?;
    let from = |first: u8, value: usize| Some((c - first) as usize + value);
    match c {
        b'0'..=b'9' => from(b'0', 0),
        b'A'..=b'Z' => from(b'A', 10),
        b'a'..=b'z' => from(b'a', 36),
        _ => None,
    }
}

/// A z above `below` and below `above`. Without one of them, there is no limit on that side.
/// `None` unless both are a z and in this order.
pub fn z_between(below: Option<&[u8]>, above: Option<&[u8]>) -> Option<Vec<u8>> {
    if !below.into_iter().chain(above).all(is_z) {
        return None;
    }
    let mut a = below.unwrap_or_default();
    let mut above = above;
    if above.is_some_and(|b| a >= b) {
        return None;
    }
    let mut out = Vec::new();
    if above.is_none() {
        let rest = after_full(a);
        out.extend_from_slice(&a[..a.len() - rest.len()]);
        a = rest;
    }
    loop {
        if let Some(b) = above {
            let same = (0..b.len())
                .take_while(|&i| a.get(i).unwrap_or(&b'0') == &b[i])
                .count();
            out.extend_from_slice(&b[..same]);
            a = a.get(same..).unwrap_or_default();
            above = Some(&b[same..]);
        }
        let low = digit(a, 0).unwrap_or(0);
        let high = above.map_or(DIGITS.len(), |b| digit(b, 0).unwrap_or(0));
        if high - low > 1 {
            out.push(DIGITS[(low + high).div_ceil(2)]);
            return Some(out);
        }
        if let Some(b) = above.filter(|b| b.len() > 1) {
            out.push(b[0]);
            return Some(out);
        }
        out.push(DIGITS[low]);
        a = a.get(1..).unwrap_or_default();
        above = None;
    }
}

#[test]
fn a_long_row_of_the_last_digit_changes_nothing() {
    let row = |count: usize, rest: &str| [&b"z".repeat(count)[..], rest.as_bytes()].concat();
    for (count, rest) in
        (0..20).flat_map(|count| [(count, ""), (count, "0"), (count, "V"), (count, "-")])
    {
        let a = row(count, rest);
        let is_plain = a.iter().all(u8::is_ascii_alphanumeric);
        assert_eq!(
            is_z(&a),
            is_plain && a.last().is_some_and(|last| *last != b'0')
        );
        for (more, other) in (0..20).flat_map(|more| [(more, "V"), (more, "zz1")]) {
            let b = row(more, other);
            assert_eq!(compare(&a, &b), a.cmp(&b));
        }
        if is_z(&a) {
            assert!(z_between(Some(&a), None).is_some_and(|z| z > a && is_z(&z)));
        }
    }
}
