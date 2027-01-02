//! Shapes that are drawn as by a pen: the movements it makes, and what of them it has made at a time.

use super::lines::{Line, lines_of, write_path};
use crate::geometry::{Box4, num};
use crate::scene::reach::{Style, matrix_of};
use crate::scene::table::Shape;
use crate::scene::value::{Object, key};
use alloc::vec::Vec;

/// What comes into sight from left to right: a fill, a picture or a line of text
#[derive(Clone, Copy, Debug)]
pub struct Band {
    pub area: Box4,
    /// Where the pen ends; the rest, up to the width, is for a wider font, and comes into sight at
    /// the end
    pub swept: f64,
}

#[derive(Clone, Debug)]
pub enum Made {
    Line(Line),
    Band(Band),
}

/// One movement of the pen, in the units of the shape before its transform
#[derive(Clone, Debug)]
pub struct Mark {
    pub work: f64,
    pub made: Made,
}

/// The parts (0 to 1) of the motion in which the pen makes each mark
pub type Parts = Vec<[f64; 2]>;

fn code_points(text: &[u8]) -> impl DoubleEndedIterator<Item = u32> {
    let starts = (0..text.len()).filter(|at| text[*at] & 0xC0 != 0x80);
    starts.map(|at| {
        let first = text[at] as u32;
        let more = |i: usize| text.get(at + i).map_or(0, |byte| *byte as u32 & 0x3F);
        match first {
            0..0x80 => first,
            0x80..0xE0 => (first & 0x1F) << 6 | more(1),
            0xE0..0xF0 => (first & 0xF) << 12 | more(1) << 6 | more(2),
            _ => (first & 7) << 18 | more(1) << 12 | more(2) << 6 | more(3),
        }
    })
}

/// As JavaScript has it
fn is_space(code: u32) -> bool {
    matches!(code, 9..=13 | 32 | 0xA0 | 0x1680 | 0x2000..=0x200A | 0x2028 | 0x2029 | 0x202F | 0x205F
        | 0x3000 | 0xFEFF)
}

pub(crate) fn text_lines(value: &[u8]) -> Vec<&[u8]> {
    let mut lines = Vec::new();
    let mut start = 0;
    let mut at = 0;
    while at < value.len() {
        let is_two = value[at..].starts_with(b"\r\n");
        if value[at] == b'\n' || value[at] == b'\r' {
            lines.push(&value[start..at]);
            at += is_two as usize;
            start = at + 1;
        }
        at += 1;
    }
    lines.push(&value[start..]);
    lines
}

fn bands_of_text(text: &Object, [x, _, width, _]: Box4) -> Vec<Band> {
    const FIRST_WIDE_CHARACTER: u32 = 0x1100;
    const NARROW: f64 = 0.55;
    const ROOM: f64 = 0.1;
    let size = text.get(&key::SIZE).number().unwrap_or(0.0);
    let value = text.get(&key::VALUE).text().map_or(&b""[..], |t| t.bytes());
    let line_height = size * 12.0 / 10.0;
    let width_of = |line: &&[u8]| {
        let codes: Vec<u32> = code_points(line).collect();
        let end = codes.iter().rposition(|code| !is_space(*code));
        let codes = codes[..end.map_or(0, |end| end + 1)].iter();
        let widths = codes.map(|code| match *code {
            0..FIRST_WIDE_CHARACTER => NARROW,
            _ => 1.0,
        });
        widths.fold(0.0, |sum, width| sum + width)
    };
    let widths: Vec<f64> = text_lines(value).iter().map(width_of).collect();
    let widest = widths.iter().copied().fold(0.0, f64::max);
    let bands = widths.iter().enumerate().filter(|(_, of)| **of != 0.0);
    bands
        .map(|(i, of)| Band {
            area: [
                x - ROOM * size,
                line_height * i as f64 - ROOM * size,
                // The font of another device can be wider
                2.0 * width + size,
                line_height + 2.0 * ROOM * size,
            ],
            swept: width * of / widest + 2.0 * ROOM * size,
        })
        .collect()
}

pub fn marks_of(shape: &Shape) -> Vec<Mark> {
    const WORK_OF_LETTERS: f64 = 3.0;
    let value = &shape.value;
    let (Some(d), style) = (value.get(&key::D).text(), Style::of(value)) else {
        return Vec::new();
    };
    let text = value.get(&key::TEXT).object();
    let has_image = !value.get(&key::IMAGE).is_undefined();
    let [a, b, c, d_, ..] = *matrix_of(value);
    let scale = num::sqrt((a * d_ - b * c).abs());
    let mut marks = Vec::new();
    if style.has(&key::STROKE_STYLE) && text.is_none() && !has_image {
        let width = style.number(&key::LINE_WIDTH, 1.0);
        marks.extend(lines_of(d.bytes()).into_iter().map(|line| Mark {
            work: line.length.max(width) * scale,
            made: Made::Line(line),
        }));
    }
    let Some(around) = shape.reach.path else {
        return marks;
    };
    if let Some(text) = text {
        let bands = bands_of_text(text, around).into_iter();
        marks.extend(bands.map(|band| Mark {
            work: WORK_OF_LETTERS * band.swept * scale,
            made: Made::Band(band),
        }));
    } else if has_image || style.has(&key::FILL_STYLE) {
        let [x, y, width, height] = around;
        let area = [x - 1.0, y - 1.0, width + 2.0, height + 2.0];
        marks.push(Mark {
            work: (area[2] + area[3]) * scale,
            made: Made::Band(Band {
                area,
                swept: area[2],
            }),
        });
    }
    marks
}

/// Draws only a part of a shape: the line along `d`, and of the fill, the text or the image what is
/// in `clip`, both in the units of the shape before its transform
#[derive(Clone, Debug, PartialEq)]
pub struct Part {
    pub d: Vec<u8>,
    pub clip: Vec<Box4>,
}

/// What there is when the pen has come this far. `None` for all of it
pub fn part_at(marks: &[Mark], parts: &Parts, progress: f64) -> Option<Part> {
    if progress >= 1.0 {
        return None;
    }
    let mut part = Part {
        d: Vec::new(),
        clip: Vec::new(),
    };
    for (mark, [from, to]) in marks.iter().zip(parts) {
        if progress <= *from {
            continue;
        }
        let share = ((progress - from) / (to - from)).min(1.0);
        match &mark.made {
            Made::Line(line) if share < 1.0 => write_path(&mut part.d, &line.start(share)),
            Made::Line(line) => line.write(&mut part.d),
            Made::Band(Band { area, swept }) => {
                let [x, y, width, height] = *area;
                let width = if share < 1.0 { swept * share } else { width };
                part.clip.push([x, y, width, height]);
            }
        }
    }
    Some(part)
}
