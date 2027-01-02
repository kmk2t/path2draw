//! The drawing as an SVG. `packages/path2draw/src/wasm/svg.ts` calls this.

use crate::buffers::{with_answer, with_input};
use crate::codec::{Reader, write_count, write_number, write_text};
use crate::drawing::{Drawing, with_drawing};
use crate::motion::{NEEDS_COLORS, answer_missing};
use alloc::vec::Vec;
use path2draw::svg::element::{Content, Element, Node};
use path2draw::svg::render::{Options, Theme};

/// The drawing is to play, and nothing moves in it
const AT_REST: u32 = 1;
/// The answer is a number that is not finite
const NOT_FINITE: u32 = 3;

/// The input is 4 bytes: the decimals, the theme (0 as drawn, 1 light, 2 dark, 3 as the one who looks
/// has it), whether the background is in it, and whether it is at rest (0), plays once (1) or again
/// and again (2). The answer is the element. Gives 0, or one of the codes
#[unsafe(no_mangle)]
extern "C" fn svg(bytes: usize) -> u32 {
    let options = with_input(bytes, |input| {
        let mut input = Reader(input);
        Options {
            precision: input.byte() as u32,
            theme: match input.byte() {
                1 => Some(Theme::Light),
                2 => Some(Theme::Dark),
                3 => Some(Theme::Auto),
                _ => None,
            },
            has_background: input.byte() != 0,
            plays: match input.byte() {
                0 => None,
                plays => Some(plays == 2),
            },
        }
    });
    with_drawing(|Drawing { store, painter, .. }| {
        if options.plays.is_some() {
            painter.motions(store, false);
            if answer_missing(painter.missing_colors()) {
                return NEEDS_COLORS;
            }
        } else {
            painter.order(store, false);
        }
        match painter.svg(&options) {
            Ok(None) => AT_REST,
            Ok(Some(element)) => {
                with_answer(|out| write_element(out, &element, &mut Vec::new()));
                0
            }
            Err(wrong) => {
                with_answer(|out| write_number(out, wrong));
                NOT_FINITE
            }
        }
    })
}

/// A name as its place among those before it, and its text the first time
fn write_name(out: &mut Vec<u8>, name: &'static str, known: &mut Vec<&'static str>) {
    let place = known.iter().position(|own| *own == name);
    out.push(place.unwrap_or(known.len()) as u8);
    if place.is_none() {
        write_text(out, name.as_bytes());
        known.push(name);
    }
}

fn write_element(out: &mut Vec<u8>, element: &Element, known: &mut Vec<&'static str>) {
    let Node {
        name,
        attributes,
        content,
    } = &**element;
    write_name(out, name, known);
    out.push(attributes.len() as u8);
    for (name, value) in attributes {
        write_name(out, name, known);
        write_text(out, value);
    }
    match content {
        Content::Text(text) => {
            out.push(1);
            write_text(out, text);
        }
        Content::Elements(all) => {
            out.push(0);
            write_count(out, all.len());
            all.iter().for_each(|one| write_element(out, one, known));
        }
    }
}
