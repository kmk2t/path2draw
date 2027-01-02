//! Whole numbers of any length: what it takes to read and write the numbers with more digits than
//! the fast ways of `num` hold, with the right last digit.

use super::num::parts;
use alloc::vec::Vec;
use core::cmp::Ordering;

/// The lowest 32 bits come first, and the last item is not 0.
#[derive(Clone)]
pub struct Big(Vec<u32>);

impl From<u64> for Big {
    fn from(n: u64) -> Self {
        let mut big = Big(Vec::with_capacity(8));
        big.0.extend_from_slice(&[n as u32, (n >> 32) as u32]);
        big.trim();
        big
    }
}

impl Big {
    fn trim(&mut self) {
        while self.0.last() == Some(&0) {
            self.0.pop();
        }
    }

    fn bits(&self) -> i32 {
        self.0.last().map_or(0, |top| {
            self.0.len() as i32 * 32 - top.leading_zeros() as i32
        })
    }

    /// `self * by + more`
    fn multiply(&mut self, by: u32, more: u32) {
        let mut carry = more as u64;
        for n in &mut self.0 {
            carry += *n as u64 * by as u64;
            *n = carry as u32;
            carry >>= 32;
        }
        if carry > 0 {
            self.0.push(carry as u32);
        }
    }

    pub fn times_ten_to(&mut self, power: u32) {
        for _ in 0..power / 9 {
            self.multiply(1_000_000_000, 0);
        }
        self.multiply(10u32.pow(power % 9), 0);
    }

    fn shift_left(&mut self, by: u32) {
        self.multiply(1 << (by % 32), 0);
        if !self.0.is_empty() {
            self.0
                .splice(0..0, core::iter::repeat_n(0, by as usize / 32));
        }
    }

    /// Divides by 2 to the power of `by`, and rounds a half up
    pub fn add_half_and_shift(&mut self, by: u32) {
        let (items, bits) = (by as usize / 32, by % 32);
        let half = by.checked_sub(1).is_some_and(|last| {
            let item = self.0.get(last as usize / 32).copied().unwrap_or(0);
            item >> (last % 32) & 1 == 1
        });
        self.0.drain(..items.min(self.0.len()));
        let mut above = 0;
        for n in self.0.iter_mut().rev() {
            let both = (above as u64) << 32 | *n as u64;
            above = *n;
            *n = (both >> bits) as u32;
        }
        self.trim();
        if half {
            self.multiply(1, 1);
        }
    }

    fn compare(&self, other: &Big) -> Ordering {
        let by_length = self.0.len().cmp(&other.0.len());
        by_length.then_with(|| self.0.iter().rev().cmp(other.0.iter().rev()))
    }

    fn subtract(&mut self, other: &Big) {
        let mut borrow = 0i64;
        for (i, n) in self.0.iter_mut().enumerate() {
            let left = *n as i64 - other.0.get(i).copied().unwrap_or(0) as i64 + borrow;
            *n = left as u32;
            borrow = left >> 32;
        }
        self.trim();
    }

    /// `self / by`, which has to be less than 2 to the power of 64, and leaves the rest
    fn divide(&mut self, by: &Big) -> u64 {
        let mut quotient = 0;
        let most = (self.bits() - by.bits()).clamp(0, 63) as u32;
        for bit in (0..=most).rev() {
            let mut part = by.clone();
            part.shift_left(bit);
            if self.compare(&part) != Ordering::Less {
                self.subtract(&part);
                quotient |= 1 << bit;
            }
        }
        quotient
    }
}

fn power_of_two(exponent: i32) -> f64 {
    f64::from_bits(((exponent + 1023) as u64) << 52)
}

/// `n * 2^exponent`, where `more` says that the exact value is a bit above `n`
fn nearest(n: u64, exponent: i32, more: bool) -> f64 {
    const LOWEST: i32 = -1074;
    let bits = 64 - n.leading_zeros() as i32;
    let dropped = (bits - 53).max(LOWEST - exponent);
    if dropped <= 0 {
        return times_two_to(n as f64, exponent);
    }
    if dropped > 64 {
        return 0.0;
    }
    let wide = (n as u128) << 1 | more as u128;
    let kept = (wide >> (dropped + 1)) as u64;
    let rest = wide & ((1 << (dropped + 1)) - 1);
    let half = 1 << dropped;
    let is_up = rest > half || (rest == half && kept & 1 == 1);
    times_two_to((kept + is_up as u64) as f64, exponent + dropped)
}

fn times_two_to(mut x: f64, mut exponent: i32) -> f64 {
    while exponent > 1000 && x.is_finite() && x != 0.0 {
        x *= power_of_two(1000);
        exponent -= 1000;
    }
    while exponent < -1000 && x != 0.0 {
        x *= power_of_two(-1000);
        exponent += 1000;
    }
    if x == 0.0 || !x.is_finite() {
        x
    } else {
        x * power_of_two(exponent)
    }
}

/// The number nearest to `n * 10^power`
pub fn decimal_to_f64(mut n: Big, power: i32) -> f64 {
    if n.0.is_empty() {
        return 0.0;
    }
    let mut by = Big::from(1);
    if power < 0 {
        by.times_ten_to(power.unsigned_abs());
    } else {
        n.times_ten_to(power as u32);
    }
    // The quotient gets 62 or 63 bits
    let shift = 62 - (n.bits() - by.bits());
    if shift > 0 {
        n.shift_left(shift as u32);
    } else {
        by.shift_left(shift.unsigned_abs());
    }
    let quotient = n.divide(&by);
    nearest(quotient, -shift, !n.0.is_empty())
}

/// The number nearest to the whole number of these digits times `10^power`
pub fn read_digits(digits: impl Iterator<Item = u8>, mut power: i32) -> f64 {
    // A half between two numbers has at most 767 digits. Of the digits after them, only whether
    // one is not 0 matters
    const MOST_DIGITS: u32 = 800;
    let mut n = Big(Vec::new());
    let mut count = 0;
    let mut more = false;
    for digit in digits {
        if count == 0 && digit == 0 {
            continue;
        }
        if count < MOST_DIGITS {
            n.multiply(10, digit as u32);
            count += 1;
        } else {
            more |= digit != 0;
            power = power.saturating_add(1);
        }
    }
    if count == 0 {
        return 0.0;
    }
    if more {
        n.multiply(10, 1);
        power -= 1;
    }
    let top = count as i32 + power;
    if top > 310 {
        f64::INFINITY
    } else if top < -330 {
        0.0
    } else {
        decimal_to_f64(n, power)
    }
}

/// The digits that `String(x)` writes for a finite `abs(x)`, as a whole number and a power of 10
pub fn digits_of(x: f64) -> (u64, i32) {
    let x = x.abs();
    if x == 0.0 {
        return (0, 0);
    }
    let (mantissa, exponent) = parts(x);
    let bits = exponent + 64 - mantissa.leading_zeros() as i32;
    let tens = libm::floor((bits - 1) as f64 * core::f64::consts::LOG10_2) as i32;
    // 15 digits tell any two numbers apart, but for the smallest ones, which have fewer bits
    let fewest = if x < f64::MIN_POSITIVE { 1 } else { 15 };
    for count in fewest..=17 {
        let mut power = tens + 1 - count;
        loop {
            let (mut n, mut by) = (Big::from(mantissa), Big::from(1));
            if exponent > 0 {
                n.shift_left(exponent as u32);
            } else {
                by.shift_left(exponent.unsigned_abs());
            }
            if power > 0 {
                by.times_ten_to(power as u32);
            } else {
                n.times_ten_to(power.unsigned_abs());
            }
            let mut digits = n.divide(&by);
            n.multiply(2, 0);
            digits += match n.compare(&by) {
                Ordering::Less => 0,
                Ordering::Equal => digits & 1,
                Ordering::Greater => 1,
            };
            if digits >= 10u64.pow(count as u32) {
                // One more digit before the point than the power of 2 tells
                power += 1;
                continue;
            }
            // Above a power of 2, numbers are twice as far apart as below it, so that the next
            // digits can still be read as `x` where the nearest ones cannot
            let above = (mantissa == 1 << 52).then_some(digits + 1);
            let is_x = |digits: &u64| decimal_to_f64(Big::from(*digits), power) == x;
            let found = [Some(digits), above].into_iter().flatten().find(is_x);
            if let Some(digits) = found.or((count == 17).then_some(digits)) {
                return without_zeros(digits, power);
            }
            break;
        }
    }
    (0, 0)
}

fn without_zeros(mut digits: u64, mut power: i32) -> (u64, i32) {
    while digits.is_multiple_of(10) {
        digits /= 10;
        power += 1;
    }
    (digits, power)
}
