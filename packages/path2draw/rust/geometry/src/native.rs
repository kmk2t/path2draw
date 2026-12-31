pub fn sin(x: f64) -> f64 {
    x.sin()
}

pub fn cos(x: f64) -> f64 {
    x.cos()
}

pub fn tan(x: f64) -> f64 {
    x.tan()
}

pub fn atan2(y: f64, x: f64) -> f64 {
    y.atan2(x)
}

/// `toFixed` rounds a half away from zero. The standard library rounds it to the even digit.
fn to_fixed(n: f64, precision: usize) -> String {
    const EVERY_DECIMAL: usize = 1074;
    let mut digits = format!("{n:.EVERY_DECIMAL$}").into_bytes();
    let left = digits.split_off(digits.len() - EVERY_DECIMAL + precision);
    if left.first().is_some_and(|&c| c >= b'5') {
        let mut carries = true;
        for c in digits.iter_mut().rev().filter(|c| c.is_ascii_digit()) {
            if *c < b'9' {
                *c += 1;
                carries = false;
                break;
            }
            *c = b'0';
        }
        if carries {
            digits.insert((n < 0.0) as usize, b'1');
        }
    }
    digits.into_iter().map(char::from).collect()
}

/// `String(n)`. Of two shortest texts that are equally near, JavaScript takes the one with the even
/// last digit, and the standard library the larger one.
fn shortest(n: f64) -> String {
    const EVERY_DIGIT: usize = 1100;
    let text = format!("{:e}", n.abs());
    let (digits, exponent) = text.split_once('e').unwrap();
    let exponent: i32 = exponent.parse().unwrap();
    let exact = format!("{:.EVERY_DIGIT$e}", n.abs());
    let (below, left) = exact.split_at(digits.len());
    let is_tie = left
        .trim_start_matches('.')
        .split('e')
        .next()
        .and_then(|left| left.strip_prefix('5'))
        .is_some_and(|rest| rest.bytes().all(|c| c == b'0'));
    let is_even = below.bytes().last().is_some_and(|c| c % 2 == 0);
    let is_same = format!("{below}e{exponent}").parse() == Ok(n.abs());
    let digits = if is_tie && is_even && is_same {
        below
    } else {
        digits
    };
    let sign = if n < 0.0 { "-" } else { "" };
    if !(-6..21).contains(&exponent) {
        let plus = if exponent > 0 { "+" } else { "" };
        return format!("{sign}{digits}e{plus}{exponent}");
    }
    let digits = digits.replace('.', "");
    if exponent < 0 {
        let zeros = "0".repeat(-exponent as usize - 1);
        return format!("{sign}0.{zeros}{digits}");
    }
    let whole = exponent as usize + 1;
    if digits.len() <= whole {
        return format!("{sign}{digits:0<whole$}");
    }
    format!("{sign}{}.{}", &digits[..whole], &digits[whole..])
}

fn javascript_text(n: f64, precision: u32) -> String {
    if n.is_nan() {
        return "NaN".into();
    }
    if n.is_infinite() {
        return if n > 0.0 { "Infinity" } else { "-Infinity" }.into();
    }
    let rounded = if n.abs() < 1e21 {
        to_fixed(n, precision as usize).parse().unwrap_or(n)
    } else {
        n
    };
    if rounded == 0.0 {
        return "0".into();
    }
    shortest(rounded)
}

pub unsafe fn write(n: f64, precision: u32, at: *mut u8) -> usize {
    let text = javascript_text(n, precision);
    unsafe { at.copy_from_nonoverlapping(text.as_ptr(), text.len()) };
    text.len()
}

pub unsafe fn read(at: *const u8, len: usize) -> f64 {
    let text = unsafe { core::slice::from_raw_parts(at, len) };
    core::str::from_utf8(text)
        .ok()
        .and_then(|text| text.parse().ok())
        .unwrap_or(f64::NAN)
}

#[cfg(test)]
mod tests {
    use super::javascript_text;

    #[test]
    fn writes_numbers_as_javascript_does() {
        for (n, precision, text) in [
            (0.1234565, 6, "0.123456"),
            (0.03125, 4, "0.0313"),
            (2.5, 0, "3"),
            (-2.5, 0, "-3"),
            (-9.9996, 3, "-10"),
            (48_751_359_921_880.06, 3, "48751359921880.06"),
            (-156_255_168_840_289.12, 2, "-156255168840289.12"),
            (123_456_789_012_345_680_000.0, 0, "123456789012345680000"),
            (0.00000123, 8, "0.00000123"),
            (100000000000.125, 2, "100000000000.13"),
            (-0.00001, 3, "0"),
            (1.5e21, 2, "1.5e+21"),
            (-123456789012.345, 2, "-123456789012.35"),
            (1e20, 0, "100000000000000000000"),
            (0.0000005, 7, "5e-7"),
            (f64::NEG_INFINITY, 2, "-Infinity"),
        ] {
            assert_eq!(javascript_text(n, precision), text);
        }
    }
}
