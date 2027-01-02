//! What moves. `packages/path2draw/src/wasm/store.ts` and `painter.ts` call these.

use crate::buffers::{with_answer, with_input};
use crate::codec::{Reader, write_count, write_number, write_text, write_value};
use crate::drawing::{Drawing, Sent, with_drawing};
use crate::paint::{write_item, write_lacking, write_numbers};
use alloc::vec::Vec;
use path2draw::motion::filter::{COLORS, Copy, Stage};
use path2draw::motion::frame::{Drawn, Live, Node, Now, Play};
use path2draw::paint::order::Item;
use path2draw::scene::value::{Text, Value};

/// There are colors that only the browser reads
pub const NEEDS_COLORS: u32 = 2;

/// Whether colors are missing. Then the answer is those
pub fn answer_missing(colors: &[Text]) -> bool {
    if !colors.is_empty() {
        with_answer(|out| {
            write_count(out, colors.len());
            colors.iter().for_each(|css| write_text(out, css.bytes()));
        });
    }
    !colors.is_empty()
}

/// The input is a list of a color as it is written and its four numbers from 0 to 1
#[unsafe(no_mangle)]
extern "C" fn learn_colors(bytes: usize) {
    let colors = with_input(bytes, |input| {
        let mut input = Reader(input);
        let count = input.count();
        let mut color = || (input.text(), [(); 4].map(|()| number(&mut input)));
        (0..count).map(|_| color()).collect()
    });
    with_drawing(|drawing| drawing.painter.learn(colors));
}

fn number(input: &mut Reader) -> f64 {
    input.numbers(1).next().unwrap_or(0.0)
}

fn read_id(input: &mut Reader) -> Option<Text> {
    (input.byte() != 0).then(|| input.text())
}

fn read_live(input: &mut Reader) -> Option<Live> {
    (input.byte() != 0).then(|| Live {
        seconds: number(input),
        held: input.texts(),
    })
}

/// What moves while the drawing is edited, and what did a moment ago. Nothing does without both
#[unsafe(no_mangle)]
extern "C" fn set_live(bytes: usize) {
    let live = with_input(bytes, |input| {
        let mut input = Reader(input);
        [(); 2].map(|()| read_live(&mut input))
    });
    with_drawing(|drawing| {
        let is_any = live.iter().any(Option::is_some);
        drawing.painter.set_live(is_any.then_some(live));
    });
}

/// The input is the id of the only shape or group that is asked for, or none, and the ids of the
/// shapes at rest. The answer is the seconds until all that plays once has ended and whether
/// something goes on, both of the whole drawing, the seconds of one round of what is asked for, and
/// whether that moves
#[unsafe(no_mangle)]
extern "C" fn motions(bytes: usize) {
    let (only, held) = with_input(bytes, |input| {
        let mut input = Reader(input);
        (read_id(&mut input), input.texts())
    });
    with_drawing(|Drawing { store, painter, .. }| {
        let motions = painter.motions(store, false);
        let (seconds, goes_on) = motions.length();
        let round = motions.round(only.as_ref());
        let is_moving = motions.is_moving(only.as_ref(), &held);
        with_answer(|out| {
            write_numbers(
                out,
                &[
                    seconds,
                    goes_on as u32 as f64,
                    round,
                    is_moving as u32 as f64,
                ],
            );
        });
    });
}

/// What the canvas shows while the drawing is played, with the draft. The input is the seconds
/// since the start, whether all starts again at its end, the id of the only shape or group that
/// plays, or none, and what is live beside it. The answer is the shapes that JavaScript lacks, and
/// what is drawn. 0, or 2 as `draw` gives it
#[unsafe(no_mangle)]
extern "C" fn play_frame(bytes: usize) -> u32 {
    let (play, live) = with_input(bytes, |input| {
        let mut input = Reader(input);
        let play = Play {
            seconds: number(&mut input),
            is_loop: input.byte() != 0,
            only: read_id(&mut input),
        };
        (play, read_live(&mut input))
    });
    with_drawing(
        |Drawing {
             store,
             painter,
             sent,
             ..
         }| {
            painter.motions(store, true);
            if answer_missing(painter.missing_colors()) {
                return NEEDS_COLORS;
            }
            let nodes = painter.frame(Now {
                play: Some(&play),
                live: live.as_ref(),
            });
            let mut items = Vec::new();
            add_items(&nodes, &mut items);
            with_answer(|out| {
                write_lacking(out, items.into_iter(), sent, store.now());
                write_nodes(out, &nodes, sent);
            });
            0
        },
    )
}

fn add_items<'a>(nodes: &'a [Node], items: &mut Vec<&'a Item>) {
    for node in nodes {
        match node {
            Node::Shape(drawn) => items.push(&drawn.item),
            Node::Faded { inside, .. } | Node::Filtered { inside, .. } => add_items(inside, items),
        }
    }
}

pub fn write_nodes(out: &mut Vec<u8>, nodes: &[Node], sent: &Sent) {
    write_count(out, nodes.len());
    for node in nodes {
        match node {
            Node::Shape(drawn) => write_drawn(out, drawn, sent),
            Node::Faded {
                opacity,
                area,
                inside,
            } => {
                out.push(1);
                write_number(out, *opacity);
                write_numbers(out, area);
                write_nodes(out, inside, sent);
            }
            Node::Filtered {
                stages,
                is_twice,
                inside,
            } => {
                out.extend([2, *is_twice as u8]);
                write_count(out, stages.len());
                for (stage, area) in stages {
                    write_stage(out, stage);
                    write_numbers(out, area);
                }
                write_nodes(out, inside, sent);
            }
        }
    }
}

/// The bits of the first byte say what follows: 4 its place, 8 its form, 16 the part of it
fn write_drawn(out: &mut Vec<u8>, drawn: &Drawn, sent: &Sent) {
    let Drawn {
        item,
        matrix,
        form,
        part,
    } = drawn;
    let has = [!drawn.is_in_place(), form.is_some(), part.is_some()];
    let bits = has.iter().rev().fold(0, |bits, has| bits * 2 + *has as u8);
    out.push(bits * 4);
    write_item(out, item, sent);
    if has[0] {
        write_numbers(out, matrix);
    }
    if let Some(form) = form {
        write_text(out, form.d.bytes());
        let style = form.style.clone();
        write_value(out, &style.map_or(Value::Undefined, Value::Object));
    }
    if let Some(part) = part {
        write_text(out, &part.d);
        write_count(out, part.clip.len());
        part.clip.iter().for_each(|area| write_numbers(out, area));
    }
}

/// The width of squares, or 0 and the copies
fn write_stage(out: &mut Vec<u8>, stage: &Stage) {
    let copies = match stage {
        Stage::Blocks(size) => return write_number(out, *size),
        Stage::Copies(copies) => copies,
    };
    write_number(out, 0.0);
    write_count(out, copies.len());
    for Copy {
        dx,
        color,
        opacity,
        band,
    } in copies
    {
        write_numbers(out, &[*dx, *opacity]);
        write_text(out, color.map_or("", |at| COLORS[at]).as_bytes());
        out.push(band.is_some() as u8);
        write_numbers(out, band.as_ref().map_or(&[], |band| &band[..]));
    }
}
