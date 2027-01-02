//! What is drawn at a time: each shape where it is then, inside of what is done to several shapes
//! as one picture.

use super::filter::{self, Filter, Stage};
use super::pen::{Part, Parts, marks_of, part_at};
use super::times::{Repeat, Times, ease, moment_at};
use super::{Actor, Entry, Kind, Motions, Moving, Resting, box_around, style_of, with};
use crate::geometry::{Box4, num};
use crate::paint::order::Item;
use crate::scene::reach::{
    IDENTITY, Reach, Style, matrix_of, multiply, with_effects, without_effects,
};
use crate::scene::table::Shape;
use crate::scene::value::{Object, Text, Value, key};
use crate::sort::sort;
use alloc::sync::Arc;
use alloc::vec::Vec;

/// The shapes move again and again while the drawing is edited, but for those that are `held`
#[derive(Clone, Debug, Default)]
pub struct Live {
    pub seconds: f64,
    pub held: Vec<Text>,
}

/// The drawing is played from its start
#[derive(Clone, Debug, Default)]
pub struct Play {
    /// The id of a shape or of a group: nothing else plays
    pub only: Option<Text>,
    pub seconds: f64,
    /// Everything starts again at the end of all that plays once
    pub is_loop: bool,
}

/// What plays. Without `play` only what is live moves, and without both nothing does
#[derive(Clone, Copy)]
pub struct Now<'a> {
    pub play: Option<&'a Play>,
    pub live: Option<&'a Live>,
}

/// The form that a shape has on its way to another one
#[derive(Clone, Debug)]
pub struct Form {
    pub d: Text,
    /// In place of its own
    pub style: Option<Object>,
}

#[derive(Clone)]
pub struct Drawn {
    pub item: Item,
    /// Goes before the transform of the shape
    pub matrix: [f64; 6],
    pub form: Option<Form>,
    /// What a pen has drawn of it. Without it, the whole shape is there
    pub part: Option<Part>,
}

pub enum Node {
    Shape(Drawn),
    /// As one picture of this opacity, in this box
    Faded {
        opacity: f64,
        area: Box4,
        inside: Vec<Node>,
    },
    /// After these stages, each with the box in which the picture is after it
    Filtered {
        stages: Vec<(Stage, Box4)>,
        /// There are stages in what is inside too
        is_twice: bool,
        inside: Vec<Node>,
    },
}

/// What is done to neighboring shapes as one picture
enum Layer {
    Opacity(f64),
    Stages(Vec<(Stage, Box4)>),
}

/// Of which motion or filters it is
#[derive(Clone, Copy, PartialEq)]
enum Of {
    Shape(usize),
    FiltersOfShape(usize),
    Group(usize),
    FiltersOfGroup(usize),
}

struct Placed {
    drawn: Drawn,
    /// From the outermost in
    layers: Vec<(Of, Layer)>,
}

/// Where a motion or a filter is in its time. With `cycle`, everything starts again after it
#[derive(Clone, Copy)]
struct Clock {
    seconds: f64,
    cycle: f64,
}

/// How a pen draws a shape
pub(crate) struct Drawing {
    /// The parts of its marks
    pub parts: Parts,
    pub times: Times,
    /// How far (0 to 1) the pen has come
    come: f64,
}

/// What each motion is at
struct Clocks<'a> {
    motions: &'a Motions,
    play: Option<(&'a Play, Clock)>,
    /// The seconds, the shapes at rest, and the seconds of a round of what plays once
    live: Option<(f64, Resting, f64)>,
}

impl<'a> Clocks<'a> {
    fn new(motions: &'a Motions, now: Now<'a>) -> Self {
        const REST_BEFORE_THE_NEXT_ROUND_SECONDS: f64 = 1.0;
        let length = motions.length().0;
        let play = now.play.map(|play| {
            let cycle = if play.is_loop { length } else { 0.0 };
            let seconds = if cycle == 0.0 {
                play.seconds
            } else {
                play.seconds % cycle
            };
            (play, Clock { seconds, cycle })
        });
        let live = now.live.map(|live| {
            let round = length + REST_BEFORE_THE_NEXT_ROUND_SECONDS;
            (live.seconds, Resting::new(motions, &live.held), round)
        });
        Clocks {
            motions,
            play,
            live,
        }
    }

    /// `None`: it is at rest
    fn of(&self, entry: Entry, times: &Times) -> Option<Clock> {
        if let Some((play, clock)) = &self.play
            && self.motions.is_asked(entry, play.only.as_ref())
        {
            return Some(*clock);
        }
        let (seconds, resting, round) = self.live.as_ref()?;
        let seconds = match times.repeat {
            Repeat::Once => seconds % round,
            _ => *seconds,
        };
        (!resting.is(entry)).then_some(Clock {
            seconds,
            cycle: 0.0,
        })
    }

    fn own(&self, actor: usize) -> Option<(&'a Moving, Clock)> {
        let own = self.motions.actors[actor].own.as_deref()?;
        Some((own, self.of(Entry::Shape(actor), &own.times)?))
    }

    fn of_group(&self, group: usize) -> Option<(&'a Moving, Clock)> {
        let motion = self.motions.groups[group].motion.as_ref()?;
        Some((motion, self.of(Entry::Group(group), &motion.times)?))
    }

    /// Whether anything changes how the shape looks
    fn moves(&self, at: usize) -> bool {
        let Actor {
            filters, around, ..
        } = &self.motions.actors[at];
        let is_going = |entry, filters: &[Filter]| {
            let first = filters.first();
            first.is_some_and(|filter| self.of(entry, &filter.times).is_some())
        };
        self.own(at).is_some()
            || is_going(Entry::FilterOfShape(at), filters)
            || around.iter().any(|group| {
                let filters = &self.motions.groups[*group].filters;
                self.of_group(*group).is_some() || is_going(Entry::Group(*group), filters)
            })
    }

    /// The matrix of a shape from the outermost group in, and how it looks on its way to another
    /// form
    fn place(&self, at: usize, is_drawn_by_a_pen: bool) -> ([f64; 6], Option<Form>) {
        let Actor { shape, around, .. } = &self.motions.actors[at];
        let own = self.own(at);
        let groups = around.iter().filter_map(|group| self.of_group(*group));
        let matrix = groups.chain(own).fold(IDENTITY, |matrix, (moving, clock)| {
            match pose(moving, clock.seconds) {
                Some(pose) => multiply(&matrix, &pose),
                None => matrix,
            }
        });
        let form = own.filter(|_| !is_drawn_by_a_pen);
        let form = form.and_then(|(moving, clock)| {
            let Kind::Morph(form) = &moving.kind else {
                return None;
            };
            let share = 1.0 - moving.times.presence(clock.seconds);
            let style = || style_of(&shape.value);
            (share != 0.0).then(|| Form {
                d: if share == 1.0 {
                    form.d.clone()
                } else {
                    Text::new(&form.morph.at(share))
                },
                style: form.looks.map(|looks| looks.style(&style(), share)),
            })
        });
        (matrix, form)
    }

    /// For each shape that a pen draws: the parts of its marks, and how far the pen has come. Those
    /// of a group are drawn one after the other
    fn pens(&self) -> Vec<Option<Drawing>> {
        let Motions { actors, groups, .. } = self.motions;
        let mut drawn: Vec<Option<Drawing>> = Vec::new();
        drawn.resize_with(actors.len(), || None);
        let mut draw = |(moving, clock): (&Moving, Clock), shapes: &[usize]| {
            let shapes = shapes.iter().copied();
            let mine: Vec<usize> = shapes
                .filter(|at| actors[*at].shape.reach.is_seen && drawn[*at].is_none())
                .collect();
            let marks = |at: &usize| actors[*at].marks.iter().flat_map(|marks| marks.iter());
            let all: f64 = mine.iter().flat_map(marks).map(|mark| mark.work).sum();
            let mut done = 0.0;
            for at in &mine {
                let parts = marks(at).map(|mark| {
                    let from = done / all;
                    done += mark.work;
                    [from, done / all]
                });
                let parts = parts.collect();
                drawn[*at] = Some(Drawing {
                    parts,
                    times: moving.times,
                    come: moving.times.presence(clock.seconds),
                });
            }
        };
        let of_groups = (0..groups.len()).filter_map(|group| {
            let going = self.of_group(group)?;
            going.0.is_draw().then_some((group, going))
        });
        let mut of_groups: Vec<_> = of_groups.collect();
        sort(&mut of_groups, |(a, _), (b, _)| {
            groups[*a].nest.depth.cmp(&groups[*b].nest.depth)
        });
        for (group, going) in of_groups {
            let members = &groups[group].nest.members;
            if matches!(going.0.kind, Kind::Draw { is_together: true }) {
                members.iter().for_each(|at| draw(going, &[*at]));
            } else {
                draw(going, members);
            }
        }
        for at in 0..actors.len() {
            if let Some(going) = self.own(at).filter(|(moving, _)| moving.is_draw()) {
                draw(going, &[at]);
            }
        }
        drawn
    }

    fn layers(&self, at: usize) -> Vec<(Of, Layer)> {
        let Motions { actors, groups, .. } = self.motions;
        let mut layers = Vec::new();
        let mut add = |of: [Of; 2], motion: Option<(&Moving, Clock)>, entry, placed: &[_]| {
            let opacity = motion.map_or(1.0, |(moving, clock)| opacity(moving, clock.seconds));
            if opacity < 1.0 {
                layers.push((of[0], Layer::Opacity(opacity)));
            }
            let mut stages = Vec::new();
            for placed in placed {
                let filter::Placed { filter, area, .. } = placed;
                let Some(Clock { seconds, cycle }) = self.of(entry, &filter.times) else {
                    continue;
                };
                if let Some(moment) = moment_at(&filter.times, filter.has_to, seconds, cycle) {
                    stages.extend(placed.stages(moment).into_iter().map(|one| (one, *area)));
                }
            }
            if !stages.is_empty() {
                layers.push((of[1], Layer::Stages(stages)));
            }
        };
        for group in &actors[at].around {
            add(
                [Of::Group(*group), Of::FiltersOfGroup(*group)],
                self.of_group(*group),
                Entry::Group(*group),
                &groups[*group].placed,
            );
        }
        add(
            [Of::Shape(at), Of::FiltersOfShape(at)],
            self.own(at),
            Entry::FilterOfShape(at),
            &actors[at].placed,
        );
        layers
    }
}

impl Drawn {
    /// It is where the drawing has it
    pub fn is_in_place(&self) -> bool {
        is_identity(&self.matrix)
    }
}

fn is_identity(matrix: &[f64; 6]) -> bool {
    *matrix == IDENTITY
}

/// Where a motion has a shape. `None`: where it is
fn pose(moving: &Moving, seconds: f64) -> Option<[f64; 6]> {
    let [x, y] = moving.middle;
    let eased = || moving.times.eased_progress(seconds);
    let around = |[a, b, c, d]: [f64; 4]| [a, b, c, d, x - a * x - c * y, y - b * x - d * y];
    match &moving.kind {
        Kind::Move([x, y]) => {
            let eased = eased();
            Some([1.0, 0.0, 0.0, 1.0, x * eased, y * eased])
        }
        Kind::Rotate(turns) => {
            let angle = turns * eased() * 2.0 * num::PI;
            let (cos, sin) = (num::cos(angle), num::sin(angle));
            Some(around([cos, sin, -sin, cos]))
        }
        Kind::Scale(scale) => {
            let scale = 1.0 + (scale - 1.0) * eased();
            Some(around([scale, 0.0, 0.0, scale]))
        }
        _ => None,
    }
}

fn opacity(moving: &Moving, seconds: f64) -> f64 {
    let times = &moving.times;
    match moving.kind {
        Kind::Fade => times.presence(seconds),
        Kind::Blink => {
            let progress = times.progress(seconds);
            if progress < 0.5 {
                1.0 - ease(&times.curve, 2.0 * progress)
            } else {
                ease(&times.curve, 2.0 * progress - 1.0)
            }
        }
        _ => 1.0,
    }
}

/// The box of a shape as it is drawn
fn area_of(drawn: &Drawn) -> Option<Box4> {
    let Shape { value, reach, .. } = &*drawn.item.shape;
    let changed = drawn.form.as_ref().map(|form| {
        let value = with(value, &form.d, form.style.clone());
        let reach = Reach::of(&value, None);
        (value, reach)
    });
    let (value, reach) = changed
        .as_ref()
        .map_or((value, reach), |(value, reach)| (value, reach));
    if is_identity(&drawn.matrix) {
        return reach.drawn;
    }
    let [x, y, width, height] = without_effects(value, reach)?;
    let [a, b, c, d, e, f] = drawn.matrix;
    let (middle_x, middle_y) = (x + width / 2.0, y + height / 2.0);
    let (to_x, to_y) = (
        a * middle_x + c * middle_y + e,
        b * middle_x + d * middle_y + f,
    );
    let half_width = (a.abs() * width + c.abs() * height) / 2.0;
    let half_height = (b.abs() * width + d.abs() * height) / 2.0;
    let moved = [
        to_x - half_width,
        to_y - half_height,
        2.0 * half_width,
        2.0 * half_height,
    ];
    Some(with_effects(moved, &Style::of(value)))
}

fn nodes_of(placed: Vec<Placed>, depth: usize) -> Vec<Node> {
    let mut nodes = Vec::new();
    let of = |one: &Placed| one.layers.get(depth).map(|(of, _)| *of);
    let mut rest = placed.into_iter().peekable();
    while let Some(one) = rest.next() {
        let first = of(&one);
        if first.is_none() {
            nodes.push(Node::Shape(one.drawn));
            continue;
        }
        let mut together = alloc::vec![one];
        while let Some(next) = rest.next_if(|next| of(next) == first) {
            together.push(next);
        }
        let stages_inside = |one: &Placed| {
            one.layers[depth + 1..]
                .iter()
                .find_map(|(_, layer)| match layer {
                    Layer::Stages(stages) => stages.last().map(|(_, area)| *area),
                    Layer::Opacity(_) => None,
                })
        };
        let node = match &together[0].layers[depth].1 {
            Layer::Opacity(opacity) => {
                let boxes = together
                    .iter()
                    .filter_map(|one| stages_inside(one).or_else(|| area_of(&one.drawn)));
                let area = box_around(boxes).filter(|_| *opacity > 0.0);
                area.map(|area| Node::Faded {
                    opacity: *opacity,
                    area,
                    inside: Vec::new(),
                })
            }
            Layer::Stages(stages) => Some(Node::Filtered {
                stages: stages.clone(),
                is_twice: together.iter().any(|one| stages_inside(one).is_some()),
                inside: Vec::new(),
            }),
        };
        if let Some(mut node) = node {
            if let Node::Faded { inside, .. } | Node::Filtered { inside, .. } = &mut node {
                *inside = nodes_of(together, depth + 1);
            }
            nodes.push(node);
        }
    }
    nodes
}

impl Motions {
    /// The shapes as they are now, from the lowest. `items` are those to draw, or else all
    #[inline(never)]
    pub fn frame(&mut self, now: Now, items: Option<&[Item]>) -> Vec<Node> {
        self.get_marks_ready();
        let clocks = Clocks::new(self, now);
        let pens = clocks.pens();
        let still = |item: &Item| Placed {
            drawn: Drawn {
                item: item.clone(),
                matrix: IDENTITY,
                form: None,
                part: None,
            },
            layers: Vec::new(),
        };
        let moved = |at: usize| {
            let actor = &self.actors[at];
            let pen = pens[at].as_ref();
            let (matrix, form) = clocks.place(at, pen.is_some());
            let marks = actor.marks.as_deref().map_or(&[][..], |marks| &marks[..]);
            Placed {
                drawn: Drawn {
                    item: Item {
                        number: actor.number,
                        shape: actor.shape.clone(),
                        is_faint: false,
                    },
                    matrix,
                    form,
                    part: pen.and_then(|pen| part_at(marks, &pen.parts, pen.come)),
                },
                layers: clocks.layers(at),
            }
        };
        let is_seen = |placed: &Placed| placed.drawn.item.shape.reach.is_seen;
        let placed: Vec<Placed> = match items {
            None => (0..self.actors.len()).map(moved).filter(is_seen).collect(),
            Some(items) => {
                let one = |item| self.place_of(item).map_or_else(|| still(item), moved);
                items.iter().map(one).filter(is_seen).collect()
            }
        };
        nodes_of(placed, 0)
    }

    /// Each shape that a pen draws
    pub(crate) fn drawn_by_pens(&self) -> Vec<Option<Drawing>> {
        let play = Play::default();
        let play = Some(&play);
        Clocks::new(self, Now { play, live: None }).pens()
    }

    pub(crate) fn get_marks_ready(&mut self) {
        let Motions { actors, groups, .. } = self;
        for actor in actors.iter_mut().filter(|actor| actor.marks.is_none()) {
            let of_groups = actor.around.iter();
            let of_groups = of_groups.filter_map(|at| groups[*at].motion.as_ref());
            if of_groups.chain(actor.own.as_deref()).any(Moving::is_draw) {
                actor.marks = Some(Arc::new(marks_of(&actor.shape)));
            }
        }
    }

    /// Which of the shapes move, by their places
    #[inline(never)]
    pub fn moving(&self, now: Now) -> Vec<bool> {
        let clocks = Clocks::new(self, now);
        (0..self.actors.len()).map(|at| clocks.moves(at)).collect()
    }

    /// The place of the actor that an item is
    pub fn place_of(&self, item: &Item) -> Option<usize> {
        let at = self.place(item.number)?;
        let is_it = Arc::ptr_eq(&self.actors[at].shape, &item.shape);
        (is_it && !item.is_faint).then_some(at)
    }
}

/// The shapes as they are seen while the drawing is edited
pub struct Seeing<'a>([Option<Clocks<'a>>; 2]);

impl<'a> Seeing<'a> {
    /// What is live, and what was a moment ago: the first press of two stops a shape, and the second
    /// is meant for where it was
    #[inline(never)]
    pub fn new(motions: &'a Motions, lives: [Option<&'a Live>; 2]) -> Self {
        Seeing(lives.map(|live| {
            let live = Some(live?);
            Some(Clocks::new(motions, Now { play: None, live }))
        }))
    }

    /// `None`: as it is in the drawing
    #[inline(never)]
    pub fn shape(&self, number: u32) -> Option<Shape> {
        let clocks = self.0.iter().flatten();
        let (at, clocks) = clocks
            .filter_map(|clocks| Some((clocks.motions.place(number)?, clocks)))
            .find(|(at, clocks)| clocks.moves(*at))?;
        let (matrix, form) = clocks.place(at, false);
        let shape = &clocks.motions.actors[at].shape;
        let mut value = match form {
            Some(form) => with(&shape.value, &form.d, form.style),
            None => shape.value.clone(),
        };
        if !is_identity(&matrix) {
            let matrix = multiply(&matrix, matrix_of(&shape.value));
            value.set(key::TRANSFORM, Value::Numbers(Arc::new(matrix)));
        }
        Some(Shape {
            serial: shape.serial,
            born: shape.born,
            reach: Reach::of(&value, Some(shape)),
            value,
        })
    }
}
