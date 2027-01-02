//! The colors of a drawing on a light and on a dark background.

use crate::geometry::num::write;
use crate::paint::color::{Color, parse, round};
use crate::scene::value::Text;
use alloc::vec::Vec;

fn linear(value: f64) -> f64 {
    if value <= 0.04045 {
        value / 12.92
    } else {
        libm::pow((value + 0.055) / 1.055, 2.4)
    }
}

fn luminance_of([red, green, blue]: [f64; 3]) -> f64 {
    0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue)
}

/// Whether a drawing with this background was made for the dark theme
pub fn is_dark(background: Option<&Text>) -> bool {
    const AS_FAR_FROM_BLACK_AS_FROM_WHITE: f64 = 0.18;
    let color = background.and_then(|css| parse(css.bytes()));
    color.is_some_and(|color| luminance_of(color.rgb) < AS_FAR_FROM_BLACK_AS_FROM_WHITE)
}

/// The color for the other theme, which is the dark one or not. Black, white and the grays change
/// places, and so does every color of the background; another color stays, unless it is too close to
/// the new background, which makes it lighter (or darker) until it can be seen. A color that cannot
/// be read stays as it is.
pub fn color_in(to_dark: bool, css: &Text, is_background: bool) -> Text {
    const DARK_PAPER: f64 = 0.09;
    const MOST_COLOR_OF_A_GRAY: f64 = 0.15;
    const LEAST_CONTRAST: f64 = 3.0;
    let Some(Color { mut rgb, alpha }) = parse(css.bytes()) else {
        return css.clone();
    };
    let least = rgb.into_iter().fold(f64::INFINITY, f64::min);
    let most = rgb.into_iter().fold(0.0, f64::max);
    if is_background || most - least < MOST_COLOR_OF_A_GRAY {
        let middle = (least + most) / 2.0;
        let turned = if to_dark {
            1.0 - (1.0 - DARK_PAPER) * middle
        } else {
            (1.0 - middle) / (1.0 - DARK_PAPER)
        };
        rgb = rgb.map(|value| (turned + value - middle).clamp(0.0, 1.0));
    } else {
        let end = if to_dark { 1.0 } else { 0.0 };
        let paper = if to_dark { linear(DARK_PAPER) } else { 1.0 };
        let is_seen = |rgb| {
            let light = luminance_of(rgb);
            (light.max(paper) + 0.05) / (light.min(paper) + 0.05) >= LEAST_CONTRAST
        };
        if is_seen(rgb) {
            return css.clone();
        }
        while !is_seen(rgb) {
            rgb = rgb.map(|value| value + (end - value) * 0.05);
        }
    }
    let mut text = Vec::new();
    if alpha.is_empty() {
        text.push(b'#');
        for value in rgb {
            let byte = round(value * 255.0) as usize;
            text.extend([byte >> 4, byte & 15].map(|digit| b"0123456789abcdef"[digit]));
        }
    } else {
        text.extend_from_slice(b"rgba(");
        for value in rgb {
            write(&mut text, round(value * 255.0), 0);
            text.push(b',');
        }
        text.extend_from_slice(&alpha);
        text.push(b')');
    }
    Text::new(&text)
}
