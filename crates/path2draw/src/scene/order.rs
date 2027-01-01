//! The place of a shape among the others: its `z`, the digits after the point of a number between 0
//! and 1. Between any two there is always another one.

use alloc::vec::Vec;

const DIGITS: &[u8; 62] = b"0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

/// Letters and digits, and no 0 at the end
pub fn is_z(text: &[u8]) -> bool {
    text.iter().all(u8::is_ascii_alphanumeric) && text.last().is_some_and(|last| *last != b'0')
}

fn digit(text: &[u8], at: usize) -> Option<usize> {
    let c = text.get(at)?;
    DIGITS.iter().position(|digit| digit == c)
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
