use alloc::vec::Vec;
use core::f64::consts::PI;

pub const TAU: f64 = PI * 2.0;

#[cfg(target_arch = "wasm32")]
mod js {
    #[link(wasm_import_module = "m")]
    unsafe extern "C" {
        pub safe fn sin(x: f64) -> f64;
        pub safe fn cos(x: f64) -> f64;
        pub safe fn tan(x: f64) -> f64;
        pub safe fn atan2(y: f64, x: f64) -> f64;
        pub fn write(n: f64, precision: u32, at: *mut u8) -> usize;
        pub fn read(at: *const u8, len: usize) -> f64;
    }
}

#[cfg(not(target_arch = "wasm32"))]
use crate::native as js;

pub use js::{atan2, cos, sin, tan};

// `f64::sqrt` and the like are in `std` only. The compiler knows these names, and makes one
// WebAssembly instruction of each.
unsafe extern "C" {
    pub safe fn sqrt(x: f64) -> f64;
    pub safe fn floor(x: f64) -> f64;
    pub safe fn ceil(x: f64) -> f64;
}

/// `Math.hypot`, with the scaling and the compensated sum of V8 (so the last bit is the same).
pub fn hypot(x: f64, y: f64) -> f64 {
    let (x, y) = (x.abs(), y.abs());
    let max = if x > y { x } else { y };
    if max == 0.0 {
        return 0.0;
    }
    let (a, b) = (x / max, y / max);
    let first = a * a;
    let second = b * b;
    let sum = first + second;
    sqrt(sum) * max
}

pub fn clamp01(x: f64) -> f64 {
    x.clamp(0.0, 1.0)
}

pub fn round(x: f64) -> f64 {
    let low = floor(x);
    if x - low >= 0.5 { low + 1.0 } else { low }
}

/// How a `Uint8ClampedArray` takes a number: a half goes to the even number
pub fn clamped(x: f64) -> u8 {
    let low = x as u8;
    let rest = x - low as f64;
    let is_up = rest > 0.5 || (rest == 0.5 && low & 1 == 1);
    low.saturating_add(is_up as u8)
}

const MOST_EXACT_DECIMALS: u32 = 3;

/// `abs(x)` in units of the last of `precision` decimals, rounded as `toFixed` does (exact value,
/// a half away from zero). `None` when it does not fit the integers used here.
fn scaled(x: f64, precision: u32) -> Option<u64> {
    let bits = x.to_bits() & !(1 << 63);
    let exponent = (bits >> 52) as i32;
    if precision > MOST_EXACT_DECIMALS || f64::from_bits(bits) >= 1e11 || exponent == 0x7ff {
        return None;
    }
    let mantissa = if exponent == 0 {
        return Some(0);
    } else {
        (bits & ((1 << 52) - 1)) | (1 << 52)
    };
    let units = mantissa * 10u64.pow(precision);
    let shift = 1075 - exponent;
    Some(if shift > 63 {
        0
    } else {
        (units + (1 << (shift - 1))) >> shift
    })
}

pub fn round2(n: f64) -> f64 {
    match scaled(n, 2) {
        Some(units) => (units as f64 / 100.0).copysign(n),
        None => {
            let mut text = [0u8; 32];
            unsafe {
                let len = js::write(n, 2, text.as_mut_ptr());
                js::read(text.as_ptr(), len)
            }
        }
    }
}

pub fn write(out: &mut Vec<u8>, n: f64, precision: u32) {
    let Some(mut units) = scaled(n, precision) else {
        out.reserve(400);
        unsafe {
            let len = js::write(n, precision, out.as_mut_ptr().add(out.len()));
            out.set_len(out.len() + len);
        }
        return;
    };
    if units == 0 {
        out.push(b'0');
        return;
    }
    let mut decimals = precision;
    while decimals > 0 && units % 10 == 0 {
        units /= 10;
        decimals -= 1;
    }
    let mut digits = [0u8; 24];
    let mut at = digits.len();
    let mut written = 0;
    while units > 0 || written <= decimals {
        if written == decimals && decimals > 0 {
            at -= 1;
            digits[at] = b'.';
        }
        at -= 1;
        digits[at] = b'0' + (units % 10) as u8;
        units /= 10;
        written += 1;
    }
    if n < 0.0 {
        at -= 1;
        digits[at] = b'-';
    }
    out.extend_from_slice(&digits[at..]);
}

const TENS: [f64; 23] = [
    1e0, 1e1, 1e2, 1e3, 1e4, 1e5, 1e6, 1e7, 1e8, 1e9, 1e10, 1e11, 1e12, 1e13, 1e14, 1e15, 1e16,
    1e17, 1e18, 1e19, 1e20, 1e21, 1e22,
];

pub fn read(text: &[u8]) -> Option<(f64, usize)> {
    let at = |i: usize| text.get(i).copied().unwrap_or(0);
    let mut i = 0;
    let negative = at(0) == b'-';
    if negative || at(0) == b'+' {
        i = 1;
    }
    let mut mantissa = 0u64;
    let mut digits = 0;
    let mut power = 0i32;
    let mut exact = true;
    let mut point = false;
    loop {
        let c = at(i);
        if c.is_ascii_digit() {
            digits += 1;
            exact &= mantissa < (1 << 53) / 10;
            if exact {
                mantissa = mantissa * 10 + (c - b'0') as u64;
                power -= point as i32;
            }
        } else if c == b'.' && !point && (digits > 0 || at(i + 1).is_ascii_digit()) {
            point = true;
        } else {
            break;
        }
        i += 1;
    }
    if digits == 0 {
        return None;
    }
    if at(i) | 32 == b'e' {
        let sign = at(i + 1);
        let mut j = i + 1 + (sign == b'+' || sign == b'-') as usize;
        if at(j).is_ascii_digit() {
            let mut exponent = 0i32;
            while at(j).is_ascii_digit() {
                exponent = (exponent * 10 + (at(j) - b'0') as i32).min(9999);
                j += 1;
            }
            power += if sign == b'-' { -exponent } else { exponent };
            i = j;
        }
    }
    let ten = TENS.get(power.unsigned_abs() as usize);
    let value = match ten {
        Some(ten) if exact => {
            let whole = mantissa as f64;
            let value = if power < 0 { whole / ten } else { whole * ten };
            if negative { -value } else { value }
        }
        _ => unsafe { js::read(text.as_ptr(), i) },
    };
    value.is_finite().then_some((value, i))
}
