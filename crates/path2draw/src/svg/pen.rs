//! The masks that let an SVG show what a pen has drawn: every mark is a white line in a mask, and
//! its one dash, as long as the line, comes in along it.

use super::animate::{Change, Write, animations_of};
use super::cycle::Stop;
use super::element::{Element, link_to, number};
use super::render::{MOVING, word_of};
use crate::geometry::num::{self, round_to};
use crate::motion::frame::Drawing;
use crate::motion::lines::{write_path, write_way};
use crate::motion::pen::{Made, Mark};
use crate::scene::reach::{Style, line_reach};
use crate::scene::table::Shape;
use crate::scene::value::key;
use alloc::vec::Vec;

/// The masks, and what puts them on the fill and on the line of a shape
pub struct Masks {
    pub markup: Vec<Element>,
    pub fill: Vec<u8>,
    pub line: Vec<u8>,
}

fn n(x: f64) -> Vec<u8> {
    number(x, 3)
}

struct Ink {
    path: Element,
    length: f64,
    swept: f64,
}

pub fn masks_of(shape: &Shape, marks: &[Mark], drawing: &Drawing, cycle: f64) -> Masks {
    let value = &shape.value;
    let style = Style::of(value);
    let has_line = style.has(&key::STROKE_STYLE);
    let line_width = style.number(&key::LINE_WIDTH, 1.0);
    let draw = |ink: Ink, [from, to]: [f64; 2]| {
        // Longer than the line, whatever length the browser finds
        let dash = ink.length * 1.02 + 1.0;
        let end = to.min(0.9999);
        let start = from.min(end - 0.00001).max(0.0);
        let stop = |at, offset| Stop::new(at, &[round_to(offset, 3)]);
        let mut stops = Vec::new();
        if start != 0.0 {
            stops.push(stop(0.0, dash + 1.0));
        }
        stops.extend([stop(start, dash + 1.0), stop(end, dash - ink.swept)]);
        if end < 0.9999 {
            stops.push(stop(end + 0.0001, 0.0));
        }
        stops.push(stop(1.0, 0.0));
        let change = Change::of("stroke-dashoffset", stops, Write::Numbers);
        ink.path
            .with(
                "stroke-dasharray",
                [&n(dash)[..], b" ", &n(dash + 2.0)].concat(),
            )
            .with_word("class", MOVING)
            .holding(animations_of(&change, &drawing.times, false, cycle))
    };
    let (mut lines, mut fills) = (Vec::new(), Vec::new());
    for (mark, part) in marks.iter().zip(&drawing.parts) {
        let mut d = Vec::new();
        match &mark.made {
            Made::Line(_) if !has_line => {}
            Made::Line(line) => {
                let width = line_width + 1.0;
                // Past the start of a closed line, so that its corner there is whole
                let again = if line.is_closed {
                    (width / line.length).min(1.0)
                } else {
                    0.0
                };
                write_path(&mut d, &line.segments);
                if again != 0.0 {
                    let start = line.start(again);
                    start.iter().for_each(|segment| write_way(&mut d, segment));
                }
                let path = Element::new("path")
                    .with("d", d)
                    .with("stroke-width", n(width))
                    .with("stroke-linecap", word_of(&style, &key::LINE_CAP, "butt"))
                    .with("stroke-linejoin", word_of(&style, &key::LINE_JOIN, "miter"))
                    .with(
                        "stroke-miterlimit",
                        n(style.number(&key::MITER_LIMIT, 10.0)),
                    );
                let ink = Ink {
                    path,
                    length: line.length * (1.0 + again),
                    swept: line.length,
                };
                lines.push(draw(ink, *part));
            }
            Made::Band(band) => {
                let [x, y, width, height] = band.area;
                d.push(b'M');
                num::write(&mut d, x, 3);
                d.push(b' ');
                num::write(&mut d, y + height / 2.0, 3);
                d.push(b'h');
                num::write(&mut d, width, 3);
                let ink = Ink {
                    path: Element::new("path")
                        .with("d", d)
                        .with("stroke-width", n(height)),
                    length: width,
                    swept: band.swept,
                };
                fills.push(draw(ink, *part));
            }
        }
    }
    let [x, y, width, height] = shape.reach.path.unwrap_or_default();
    let size = value.get(&key::TEXT).object();
    let size = size.and_then(|text| text.get(&key::SIZE).number());
    let room = 1.0
        + match size {
            Some(size) => width + height + size,
            None if has_line => line_reach(&style),
            None => 0.0,
        };
    let name = |of: &[u8]| [b"p2d-", of, b"-", shape.id()].concat();
    let mut markup = Vec::new();
    for (of, content) in [(&b"fill"[..], fills), (b"line", lines)] {
        if content.is_empty() {
            continue;
        }
        let white = Element::new("g")
            .with_word("fill", "none")
            .with_word("stroke", "#fff")
            .holding(content);
        markup.push(
            Element::new("mask")
                .with("id", name(of))
                .with_word("maskUnits", "userSpaceOnUse")
                .with("x", n(x - room))
                .with("y", n(y - room))
                .with("width", n(width + 2.0 * room))
                .with("height", n(height + 2.0 * room))
                .holding(Vec::from([white])),
        );
    }
    Masks {
        markup,
        fill: link_to(&name(b"fill")),
        line: link_to(&name(b"line")),
    }
}
