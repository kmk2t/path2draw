//! Numbers as JavaScript reads, rounds and writes them, and the functions of `Math`.

use super::big::{Big, decimal_to_f64, digits_of};
use alloc::vec::Vec;
pub use core::f64::consts::PI;

pub use libm::{atan2, ceil, cos, floor, sin, sqrt, tan};

pub const TAU: f64 = PI * 2.0;

/// `Math.hypot` of V8: it scales first, so the last bit is the same.
pub fn hypot(x: f64, y: f64) -> f64 {
    let (x, y) = (x.abs(), y.abs());
    let max = if x > y { x } else { y };
    if max == 0.0 {
        return 0.0;
    }
    let (a, b) = (x / max, y / max);
    sqrt(a * a + b * b) * max
}

pub fn clamp01(x: f64) -> f64 {
    x.clamp(0.0, 1.0)
}

const MANTISSA: u64 = (1 << 52) - 1;

/// The whole number and the power of 2 that make a finite `abs(x)`.
pub(super) fn parts(x: f64) -> (u64, i32) {
    let bits = x.abs().to_bits();
    let exponent = (bits >> 52) as i32;
    if exponent == 0 {
        (bits, -1074)
    } else {
        ((bits & MANTISSA) | (MANTISSA + 1), exponent - 1075)
    }
}

/// `abs(x)` in units of the last of `precision` decimals, rounded as `toFixed` does: by the exact
/// value, a half away from zero. `None` when there are more than 15 digits, where the text of
/// JavaScript can be another one.
fn units(x: f64, precision: u32) -> Option<u64> {
    const FIFTEEN_DIGITS: u128 = 1_000_000_000_000_000;
    let (mantissa, exponent) = parts(x);
    if exponent >= 0 || precision > 20 {
        return None;
    }
    let shift = -exponent;
    if precision <= 3 && shift < 64 {
        let units = (mantissa * 10u64.pow(precision) + (1 << (shift - 1))) >> shift;
        return (units < FIFTEEN_DIGITS as u64).then_some(units);
    }
    if shift > 126 {
        return Some(0);
    }
    let units = (mantissa as u128 * 10u128.pow(precision) + (1 << (shift - 1))) >> shift;
    (units < FIFTEEN_DIGITS).then_some(units as u64)
}

const TENS: [f64; 23] = [
    1e0, 1e1, 1e2, 1e3, 1e4, 1e5, 1e6, 1e7, 1e8, 1e9, 1e10, 1e11, 1e12, 1e13, 1e14, 1e15, 1e16,
    1e17, 1e18, 1e19, 1e20, 1e21, 1e22,
];

/// `Number(x.toFixed(precision))`. A number that is not finite stays as it is.
pub fn round_to(x: f64, precision: u32) -> f64 {
    if !x.is_finite() {
        return x;
    }
    if let Some(units) = units(x, precision) {
        return (units as f64 / TENS[precision as usize]).copysign(x);
    }
    let (mantissa, exponent) = parts(x);
    if exponent >= 0 {
        return x;
    }
    let mut scaled = Big::from(mantissa);
    scaled.times_ten_to(precision);
    scaled.add_half_and_shift((-exponent) as u32);
    decimal_to_f64(scaled, -(precision as i32)).copysign(x)
}

pub fn round2(x: f64) -> f64 {
    round_to(x, 2)
}

/// `String(Number(x.toFixed(precision)))`, with `-0` as `0`.
pub fn write(out: &mut Vec<u8>, x: f64, precision: u32) {
    if !x.is_finite() {
        out.extend_from_slice(if x.is_nan() {
            b"NaN"
        } else if x > 0.0 {
            b"Infinity"
        } else {
            b"-Infinity"
        });
        return;
    }
    let (digits, power) = match units(x, precision) {
        Some(units) => (units, -(precision as i32)),
        None => digits_of(round_to(x, precision)),
    };
    write_decimal(out, x < 0.0, digits, power);
}

/// `String(x)`, with `-0` as `0`, for a finite number
pub fn write_all(out: &mut Vec<u8>, x: f64) {
    let (digits, power) = digits_of(x);
    write_decimal(out, x < 0.0, digits, power);
}

/// `digits * 10^power` as JavaScript writes a number
fn write_decimal(out: &mut Vec<u8>, negative: bool, mut digits: u64, mut power: i32) {
    if digits == 0 {
        out.push(b'0');
        return;
    }
    while power < 0 && digits.is_multiple_of(10) {
        digits /= 10;
        power += 1;
    }
    let mut text = [0u8; 20];
    let mut at = text.len();
    let mut rest = digits;
    while rest > 0 {
        at -= 1;
        text[at] = b'0' + (rest % 10) as u8;
        rest /= 10;
    }
    let text = &text[at..];
    let before_point = text.len() as i32 + power;
    if negative {
        out.push(b'-');
    }
    if !(-5..=21).contains(&before_point) {
        let end = text.iter().rposition(|&c| c != b'0').unwrap_or(0);
        out.push(text[0]);
        if end > 0 {
            out.push(b'.');
            out.extend_from_slice(&text[1..=end]);
        }
        out.extend_from_slice(if before_point > 0 { b"e+" } else { b"e-" });
        write_decimal(out, false, (before_point - 1).unsigned_abs() as u64, 0);
    } else if power >= 0 {
        out.extend_from_slice(text);
        out.extend((0..power).map(|_| b'0'));
    } else if before_point > 0 {
        let (whole, rest) = text.split_at(before_point as usize);
        out.extend_from_slice(whole);
        out.push(b'.');
        out.extend_from_slice(rest);
    } else {
        out.extend_from_slice(b"0.");
        out.extend((before_point..0).map(|_| b'0'));
        out.extend_from_slice(text);
    }
}

/// The number at the start of `text`, as the grammar of SVG path data has it, and its length.
/// `None` when there is none, or when it is too big for a number.
pub fn read(text: &[u8]) -> Option<(f64, usize)> {
    const MOST_EXACT: u64 = (1 << 53) / 10;
    let at = |i: usize| text.get(i).copied().unwrap_or(0);
    let mut i = 0;
    let negative = at(0) == b'-';
    if negative || at(0) == b'+' {
        i = 1;
    }
    let start = i;
    let mut mantissa = 0u64;
    let mut exact = true;
    // The digits from `i`, which ends after them
    let mut digits = |i: &mut usize| {
        let from = *i;
        while let digit @ 0..=9 = at(*i).wrapping_sub(b'0') {
            if mantissa < MOST_EXACT {
                mantissa = mantissa * 10 + digit as u64;
            } else {
                exact = false;
            }
            *i += 1;
        }
        *i - from
    };
    let whole = digits(&mut i);
    let mut power = 0i32;
    if at(i) == b'.' && (whole > 0 || at(i + 1).is_ascii_digit()) {
        i += 1;
        power = -(digits(&mut i) as i32);
    } else if whole == 0 {
        return None;
    }
    let end = i;
    if at(i) | 32 == b'e' {
        let sign = at(i + 1);
        let mut j = i + 1 + (sign == b'+' || sign == b'-') as usize;
        if at(j).is_ascii_digit() {
            let mut exponent = 0i32;
            while at(j).is_ascii_digit() {
                exponent = (exponent * 10 + (at(j) - b'0') as i32).min(99_999);
                j += 1;
            }
            power = power.saturating_add(if sign == b'-' { -exponent } else { exponent });
            i = j;
        }
    }
    let ten = TENS.get(power.unsigned_abs() as usize);
    let value = match ten {
        Some(ten) if exact && power < 0 => mantissa as f64 / ten,
        Some(ten) if exact => mantissa as f64 * ten,
        _ => {
            let digits = text[start..end].iter().filter(|c| c.is_ascii_digit());
            super::big::read_digits(digits.map(|c| c - b'0'), power)
        }
    };
    let value = if negative { -value } else { value };
    value.is_finite().then_some((value, i))
}
