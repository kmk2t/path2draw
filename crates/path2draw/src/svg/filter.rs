//! A glitch or a mosaic as the `<filter>` of an SVG, which changes only its numbers.

use super::animate::seconds as in_seconds;
use super::element::{Element, link_to, number};
use crate::geometry::num::ceil;
use crate::motion::filter::{COLORS, Copy, Placed, Stage};
use crate::motion::times::{A_LITTLE, FRAMES_IN_A_SECOND, Repeat, moment_at};
use alloc::vec::Vec;

/// Some time of a filter: its frames from `begin` on, which start again when it repeats
struct Part {
    begin: f64,
    /// Without it, it is one frame that stays
    seconds: Option<f64>,
    repeats: bool,
    frames: Vec<Frame>,
}

struct Frame {
    /// The seconds after `begin`
    from: f64,
    /// Without any, the picture is as it is
    stages: Vec<Stage>,
}

fn stages_of(placed: &Placed, time: f64, cycle: f64) -> Vec<Stage> {
    let moment = moment_at(&placed.filter.times, placed.filter.has_to, time, cycle);
    moment.map_or_else(Vec::new, |moment| placed.stages(moment))
}

/// The times up to `end` at which the clock starts or the filter ends, in their order
fn starts_of_the_clock(placed: &Placed, end: f64) -> Vec<f64> {
    let (times, has_to) = (&placed.filter.times, placed.filter.has_to);
    let (delay, round) = (times.delay, times.there_and_back());
    match (times.repeat != Repeat::Once, has_to) {
        (false, true) => Vec::from([delay + round]),
        (false, false) => Vec::from([delay, delay + round]),
        (true, false) => Vec::from([delay]),
        (true, true) => {
            let rounds = ceil((end - delay) / round).max(0.0) as u32;
            (0..rounds).map(|k| delay + k as f64 * round).collect()
        }
    }
}

fn part(placed: &Placed, [begin, seconds]: [f64; 2], repeats: bool, cycle: f64) -> Part {
    let end = begin + seconds;
    let inner = starts_of_the_clock(placed, end).into_iter();
    let inner = inner.filter(|at| *at > begin && *at < end);
    let starts: Vec<f64> = [begin].into_iter().chain(inner).collect();
    let mut frames = Vec::new();
    for (i, start) in starts.iter().enumerate() {
        let next = starts.get(i + 1).map_or(end, |next| next.min(end));
        let times = (0_u32..).map(|k| start + k as f64 / FRAMES_IN_A_SECOND);
        frames.extend(
            times
                .take_while(|from| *from < next - A_LITTLE)
                .map(|from| Frame {
                    from: from - begin,
                    stages: stages_of(placed, from, cycle),
                }),
        );
    }
    Part {
        begin,
        seconds: Some(seconds),
        repeats,
        frames,
    }
}

/// Each part is one animation, with all frames of its time. There is none that does nothing
fn parts_of(placed: &Placed, cycle: f64) -> Vec<Part> {
    /// The frames after which a filter that is always as strong looks the same again
    const FRAMES_OF_A_PATTERN: f64 = 24.0;
    let times = &placed.filter.times;
    let (delay, round) = (times.delay, times.there_and_back());
    let mut made = Vec::new();
    if cycle != 0.0 {
        made.push(part(placed, [0.0, cycle], true, cycle));
    } else if times.repeat != Repeat::Once {
        if delay != 0.0 {
            made.push(part(placed, [0.0, delay], false, cycle));
        }
        let lasts = if placed.filter.has_to {
            round
        } else {
            FRAMES_OF_A_PATTERN / FRAMES_IN_A_SECOND
        };
        made.push(part(placed, [delay, lasts], true, cycle));
    } else {
        made.push(part(placed, [0.0, delay + round], false, cycle));
        made.push(Part {
            begin: delay + round,
            seconds: None,
            repeats: false,
            frames: Vec::from([Frame {
                from: 0.0,
                stages: stages_of(placed, delay + round, cycle),
            }]),
        });
    }
    made.retain(|part| part.frames.iter().any(|frame| !frame.stages.is_empty()));
    made
}

/// The animation of a part, with the values that differ from the one before
fn animate(name: &'static str, part: &Part, values: &[Vec<u8>]) -> Element {
    let begin = (part.begin != 0.0).then(|| in_seconds(part.begin));
    let Some(seconds) = part.seconds else {
        return Element::new("set")
            .with_word("attributeName", name)
            .with("to", values[0].clone())
            .with_some("begin", begin);
    };
    let changes = values.iter().enumerate();
    let changes = changes.filter(|(i, value)| *i == 0 || values[i - 1] != **value);
    let (at, changed): (Vec<Vec<u8>>, Vec<&[u8]>) = changes
        .map(|(i, value)| (number(part.frames[i].from / seconds, 6), &value[..]))
        .unzip();
    Element::new("animate")
        .with_word("attributeName", name)
        .with("values", changed.join(&b';'))
        .with_some("keyTimes", (at.len() > 1).then(|| at.join(&b';')))
        .with_word("calcMode", "discrete")
        .with_some("begin", begin)
        .with("dur", in_seconds(seconds))
        .with_some("repeatCount", part.repeats.then(|| b"indefinite".to_vec()))
}

/// A number that is the same in every frame, or one for each. First of which stage
#[derive(Clone, Copy)]
enum Changing {
    /// Of which copy
    Shift(usize, usize),
    Size(usize),
    /// The middle of a square, from this place
    Middle(usize, f64),
    Closed(usize),
    Blur(usize),
}

const CLOSED: f64 = 4.0;

impl Changing {
    fn of(self, stages: &[Stage]) -> f64 {
        const BLUR_OF_A_SQUARE: f64 = 0.35;
        let size = |stage: usize| match stages.get(stage) {
            Some(Stage::Blocks(size)) => *size,
            _ => 1.0,
        };
        match self {
            Changing::Shift(stage, copy) => match stages.get(stage) {
                Some(Stage::Copies(copies)) => copies.get(copy).map_or(0.0, |copy| copy.dx),
                _ => 0.0,
            },
            Changing::Size(stage) => size(stage),
            Changing::Middle(stage, from) => from + (size(stage) - 1.0) / 2.0,
            // At least a pixel in an SVG a quarter of its size; a square that is empty is wider
            // than twice this
            Changing::Closed(stage) => ((size(stage) - 1.0) / 2.0).min(CLOSED),
            Changing::Blur(stage) => size(stage) * BLUR_OF_A_SQUARE,
        }
    }
}

#[derive(Clone, Debug)]
pub struct Markup {
    pub filter: Element,
    /// What puts the filter on the element that it is in, while the picture is not as it is
    pub animations: Vec<Element>,
}

struct Maker<'a> {
    parts: &'a [Part],
    first: &'a [Stage],
    steps: Vec<Element>,
}

fn n(x: f64) -> Vec<u8> {
    number(x, 3)
}

fn stage_name(stage: usize) -> Vec<u8> {
    [&b"s"[..], &number(stage as f64, 0)].concat()
}

impl Maker<'_> {
    fn primitive(&mut self, element: Element, changing: &[(&'static str, Changing)]) {
        let mut element = element;
        let mut animations = Vec::new();
        for (key, of) in changing {
            let now = n(of.of(self.first));
            for part in self.parts {
                // While the filter is off, its numbers are those of before
                let on = part.frames.iter().find(|frame| !frame.stages.is_empty());
                let mut last = on.map_or(self.first, |frame| &frame.stages);
                let values = part.frames.iter().map(|frame| {
                    if !frame.stages.is_empty() {
                        last = &frame.stages;
                    }
                    n(of.of(last))
                });
                let values: Vec<Vec<u8>> = values.collect();
                if values.iter().any(|value| *value != now) {
                    animations.push(animate(key, part, &values));
                }
            }
            element = element.with(key, now);
        }
        self.steps.push(element.holding(animations));
    }

    fn squares(&mut self, stage: usize, from: Vec<u8>, [x, y, width, height]: [f64; 4]) {
        let region = region_of([x, y, width, height]);
        let [blur, size] = [Changing::Blur(stage), Changing::Size(stage)];
        self.primitive(
            Element::new("feGaussianBlur")
                .with("in", from)
                .with_word("result", "a"),
            &[("stdDeviation", blur)],
        );
        // A dot in the middle of each square keeps its color, and then grows to the whole of it
        self.primitive(
            Element::new("feFlood")
                .with_word("width", "1")
                .with_word("height", "1"),
            &[
                ("x", Changing::Middle(stage, x)),
                ("y", Changing::Middle(stage, y)),
            ],
        );
        self.primitive(
            Element::new("feOffset").with("x", n(x)).with("y", n(y)),
            &[("width", size), ("height", size)],
        );
        self.steps.push(Element::new("feTile"));
        // Where the SVG is made smaller, a dot is less than a pixel, and would be pale
        let opaque = Element::new("feFuncA")
            .with_word("type", "linear")
            .with_word("slope", "9");
        self.steps.push(
            Element::new("feComponentTransfer")
                .with_word("result", "b")
                .holding(Vec::from([opaque])),
        );
        self.steps.push(
            Element::new("feComposite")
                .with_word("in", "a")
                .with_word("in2", "b")
                .with_word("operator", "in")
                .with("x", n(x))
                .with("width", n(width))
                .with("y", n(y))
                .with("height", n(height)),
        );
        let morphology = |operator| Element::new("feMorphology").with_word("operator", operator);
        let closed = [("radius", Changing::Closed(stage))];
        self.primitive(
            with_region(morphology("dilate"), region),
            &[("radius", Changing::Middle(stage, 0.0))],
        );
        // Closes the lines between the squares where a pixel of the screen is not one of the drawing
        self.primitive(morphology("dilate"), &closed);
        self.primitive(
            morphology("erode").with("result", stage_name(stage)),
            &closed,
        );
    }

    fn copy(&mut self, copy: &Copy, [stage, at]: [usize; 2], from: Vec<u8>, area: [f64; 4]) {
        let [x, y, width, _] = area;
        let result = name_of_copy(stage, at);
        let flood = Element::new("feFlood");
        let within = Element::new("feComposite");
        let mut moved = Element::new("feOffset");
        if let Some([top, height]) = copy.band {
            // Not with the region of the feOffset: WebKit draws nothing at all when one has nothing
            // in it
            self.steps.push(
                flood
                    .with("x", n(x))
                    .with("width", n(width))
                    .with("y", n(y + top))
                    .with("height", n(height)),
            );
            self.steps
                .push(within.with("in", from).with_word("operator", "in"));
        } else if let Some(color) = copy.color {
            self.steps.push(
                flood
                    .with_word("flood-color", COLORS[color])
                    .with("flood-opacity", n(copy.opacity)),
            );
            self.steps
                .push(within.with("in2", from).with_word("operator", "in"));
        } else {
            moved = moved.with("in", from);
        }
        self.primitive(
            moved.with("result", result),
            &[("dx", Changing::Shift(stage, at))],
        );
    }
}

fn name_of_copy(stage: usize, copy: usize) -> Vec<u8> {
    [&stage_name(stage)[..], b"c", &number(copy as f64, 0)].concat()
}

fn region_of([x, y, width, height]: [f64; 4]) -> [f64; 4] {
    // The squares are closed that far past their edge
    let room = CLOSED + 1.0;
    [x - room, y - room, width + 2.0 * room, height + 2.0 * room]
}

fn with_region(element: Element, [x, y, width, height]: [f64; 4]) -> Element {
    element
        .with("x", n(x))
        .with("y", n(y))
        .with("width", n(width))
        .with("height", n(height))
}

/// `None` for a filter that never does anything
pub fn markup(placed: &Placed, id: &[u8], cycle: f64) -> Option<Markup> {
    let parts = parts_of(placed, cycle);
    let frames = parts.first()?.frames.iter();
    let first = &{ frames }.find(|frame| !frame.stages.is_empty())?.stages;
    let area = placed.area;
    let mut maker = Maker {
        parts: &parts,
        first,
        steps: Vec::new(),
    };
    for (s, stage) in first.iter().enumerate() {
        let source = || match s.checked_sub(1) {
            Some(before) => stage_name(before),
            None => b"SourceGraphic".to_vec(),
        };
        match stage {
            Stage::Blocks(_) => maker.squares(s, source(), area),
            Stage::Copies(copies) => {
                for (c, copy) in copies.iter().enumerate() {
                    maker.copy(copy, [s, c], source(), area);
                }
                let nodes = (0..copies.len())
                    .map(|c| Element::new("feMergeNode").with("in", name_of_copy(s, c)));
                maker.steps.push(
                    Element::new("feMerge")
                        .with("result", stage_name(s))
                        .holding(nodes.collect()),
                );
            }
        }
    }
    let filter = Element::new("filter")
        .with("id", id.to_vec())
        .with_word("filterUnits", "userSpaceOnUse");
    let filter = with_region(filter, region_of(area))
        .with_word("color-interpolation-filters", "sRGB")
        .holding(maker.steps);
    let animations = parts.iter().map(|part| {
        let value = |frame: &Frame| match frame.stages.is_empty() {
            true => b"none".to_vec(),
            false => link_to(id),
        };
        let values: Vec<Vec<u8>> = part.frames.iter().map(value).collect();
        animate("filter", part, &values)
    });
    Some(Markup {
        filter,
        animations: animations.collect(),
    })
}
