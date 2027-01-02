//! The colors of CSS that can be read without a browser.

use crate::geometry::num::{floor, read, write};
use alloc::vec::Vec;

/// Red, green, blue and opacity, each from 0 to 1
pub type Rgba = [f64; 4];

pub(crate) struct Color {
    pub rgb: [f64; 3],
    /// As it was written, or empty
    pub alpha: Vec<u8>,
}

const NAMED: [(&[u8], u32); 27] = [
    (b"black", 0),
    (b"white", 0xffffff),
    (b"gray", 0x808080),
    (b"grey", 0x808080),
    (b"silver", 0xc0c0c0),
    (b"dimgray", 0x696969),
    (b"dimgrey", 0x696969),
    (b"darkgray", 0xa9a9a9),
    (b"darkgrey", 0xa9a9a9),
    (b"lightgray", 0xd3d3d3),
    (b"lightgrey", 0xd3d3d3),
    (b"whitesmoke", 0xf5f5f5),
    (b"red", 0xff0000),
    (b"maroon", 0x800000),
    (b"yellow", 0xffff00),
    (b"olive", 0x808000),
    (b"lime", 0x00ff00),
    (b"green", 0x008000),
    (b"aqua", 0x00ffff),
    (b"cyan", 0x00ffff),
    (b"teal", 0x008080),
    (b"blue", 0x0000ff),
    (b"navy", 0x000080),
    (b"fuchsia", 0xff00ff),
    (b"magenta", 0xff00ff),
    (b"purple", 0x800080),
    (b"orange", 0xffa500),
];

pub(crate) fn round(x: f64) -> f64 {
    floor(x + 0.5)
}

/// Reads a hex color, `rgb()` and a common name
pub(crate) fn parse(css: &[u8]) -> Option<Color> {
    let text = css.trim_ascii().to_ascii_lowercase();
    if let Some((_, rgb)) = NAMED.iter().find(|(name, _)| *name == text) {
        let part = |shift: u32| ((rgb >> shift) & 255) as f64 / 255.0;
        return Some(Color {
            rgb: [part(16), part(8), part(0)],
            alpha: Vec::new(),
        });
    }
    match text.strip_prefix(b"#") {
        Some(digits) => hex(digits),
        None => function(&text),
    }
}

fn hex(digits: &[u8]) -> Option<Color> {
    let values: Option<Vec<u32>> = digits.iter().map(|c| (*c as char).to_digit(16)).collect();
    let values = values?;
    let bytes: Vec<u32> = match values.len() {
        3 | 4 => values.iter().map(|digit| digit * 17).collect(),
        6 | 8 => values
            .chunks(2)
            .map(|pair| pair[0] * 16 + pair[1])
            .collect(),
        _ => return None,
    };
    let mut alpha = Vec::new();
    if let Some(byte) = bytes.get(3).filter(|byte| **byte != 255) {
        write(&mut alpha, round(*byte as f64 / 255.0 * 1000.0) / 1000.0, 3);
    }
    Some(Color {
        rgb: [bytes[0], bytes[1], bytes[2]].map(|byte| byte as f64 / 255.0),
        alpha,
    })
}

fn skip(text: &[u8], is_skipped: impl Fn(&u8) -> bool) -> &[u8] {
    let count = text.iter().take_while(|c| is_skipped(c)).count();
    &text[count..]
}

fn function(text: &[u8]) -> Option<Color> {
    let text = text.strip_prefix(b"rgb")?;
    let text = text.strip_prefix(b"a").unwrap_or(text);
    let mut rest = text.strip_prefix(b"(")?.strip_suffix(b")")?;
    let mut rgb = [0.0; 3];
    for (i, value) in rgb.iter_mut().enumerate() {
        let after = skip(rest, |c| c.is_ascii_whitespace() || i > 0 && *c == b',');
        if i > 0 && after.len() == rest.len() {
            return None;
        }
        let digits = after
            .iter()
            .take_while(|c| c.is_ascii_digit() || **c == b'.')
            .count();
        let (number, length) = read(&after[..digits])?;
        if length != digits {
            return None;
        }
        *value = (number / 255.0).min(1.0);
        rest = &after[digits..];
    }
    let rest = rest.trim_ascii();
    let alpha = match rest.split_first() {
        None => &[][..],
        Some((b',' | b'/', alpha)) => alpha.trim_ascii_start(),
        Some(_) => return None,
    };
    let number = alpha.strip_suffix(b"%").unwrap_or(alpha);
    let is_number = number.iter().all(|c| c.is_ascii_digit() || *c == b'.');
    if !is_number || number.is_empty() && !rest.is_empty() {
        return None;
    }
    Some(Color {
        rgb,
        alpha: alpha.to_vec(),
    })
}

/// `None` for a color that only a browser reads
pub fn rgba_of(css: &[u8]) -> Option<Rgba> {
    let Color { rgb, alpha } = parse(css)?;
    let [red, green, blue] = rgb;
    let share = match read(&alpha) {
        Some((share, _)) if alpha.ends_with(b"%") => share / 100.0,
        Some((share, _)) => share,
        None => 1.0,
    };
    Some([red, green, blue, share.min(1.0)])
}
