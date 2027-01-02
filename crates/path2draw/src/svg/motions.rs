//! What moves in an SVG: the elements that animate each shape and each group.

use super::animate::{Change, Write, animations_of, from_to};
use super::cycle::Stop;
use super::element::Element;
use super::filter::{Markup, markup};
use super::pen::{Masks, masks_of};
use super::theme::color_in;
use crate::geometry::Box4;
use crate::geometry::num::{ceil, floor};
use crate::motion::filter::Placed;
use crate::motion::look::{Colors, Looks};
use crate::motion::{
    Actor, Form, Group, Kind, Motions, Moving, box_of_way, sides_around, style_of,
};
use crate::paint::color::Rgba;
use crate::paint::order::Item;
use crate::scene::reach::Style;
use crate::scene::table::{Shape, Table};
use crate::scene::value::{Text, key};
use alloc::vec::Vec;
use core::iter::once;

#[derive(Default)]
pub struct OfGroup {
    /// Of a group that is moved as a whole
    pub animations: Option<Vec<Element>>,
    pub filters: Option<Vec<Markup>>,
}

pub struct OfShape {
    pub around: Option<Vec<Element>>,
    /// Each goes around those after it
    pub inside_the_filter: Vec<Vec<Element>>,
    pub filters: Vec<Markup>,
    /// Around its way inside its effects
    pub area: Box4,
}

/// What animates the form of a shape, and its look
pub struct Morphing {
    /// At rest. Without a `fill` and a `stroke`, its colors do not change. The `d` is built as those
    /// of the animations: WebKit draws a broken path when the `d` under a frozen animation has
    /// another number of curves
    pub attributes: Vec<(&'static str, Vec<u8>)>,
    pub animations: Vec<Element>,
}

pub struct Animated {
    pub has_morphs: bool,
    pub has_filters: bool,
    pub area: Box4,
    pub groups: Vec<OfGroup>,
    pub shapes: Vec<Option<OfShape>>,
    pub masks: Vec<Option<Masks>>,
    /// Of each way to change the colors one
    pub morphs: Vec<Vec<Morphing>>,
}

fn changes_of(moving: &Moving) -> Vec<Change<'static>> {
    let [x, y] = moving.middle;
    let opacity = |stops| Change::of("opacity", stops, Write::Numbers);
    match moving.kind {
        Kind::Move(by) => Vec::from([Change::turn("translate", false, &[0.0, 0.0], &by)]),
        Kind::Rotate(turns) => Vec::from([Change::turn(
            "rotate",
            false,
            &[0.0, x, y],
            &[turns * 360.0, x, y],
        )]),
        Kind::Scale(scale) => {
            // An SVG scales around its corner: this moves the middle back to where it was
            let back = 1.0 - scale;
            Vec::from([
                Change::turn("translate", false, &[0.0, 0.0], &[x * back, y * back]),
                Change::turn("scale", true, &[1.0], &[scale]),
            ])
        }
        Kind::Fade => Vec::from([opacity(from_to(&[0.0], &[1.0]))]),
        Kind::Blink => {
            let stops = [(0.0, 1.0), (0.5, 0.0), (1.0, 1.0)];
            Vec::from([opacity(
                stops.map(|(at, value)| Stop::new(at, &[value])).into(),
            )])
        }
        Kind::Draw { .. } | Kind::Morph(_) | Kind::Nothing => Vec::new(),
    }
}

fn is_fade(moving: &Moving) -> bool {
    matches!(moving.kind, Kind::Fade | Kind::Blink)
}

fn is_blink(moving: &Moving) -> bool {
    matches!(moving.kind, Kind::Blink)
}

fn animation_of(moving: &Moving, cycle: f64) -> Vec<Element> {
    let changes = changes_of(moving).into_iter();
    changes
        .flat_map(|change| animations_of(&change, &moving.times, is_blink(moving), cycle))
        .collect()
}

fn markup_of(placed: &[Placed], id: &[u8], cycle: f64) -> Vec<Markup> {
    let made = placed.iter().filter_map(|one| {
        let kind: &[u8] = if one.filter.is_glitch {
            b"glitch"
        } else {
            b"mosaic"
        };
        markup(one, &[b"p2d-", kind, b"-", id].concat(), cycle)
    });
    made.collect()
}

/// What changes of the attributes of a shape that turns into another. The colors are written without
/// their opacity, which has an attribute of its own
fn changes_of_the_look(looks: &Looks) -> Vec<(&'static str, [Vec<f64>; 2], Write<'static>)> {
    let Looks { from, to } = looks;
    let mut changes = Vec::new();
    let paints = [
        ("fill", "fill-opacity", from.fill.zip(to.fill)),
        ("stroke", "stroke-opacity", from.stroke.zip(to.stroke)),
    ];
    for (color, opacity, both) in paints {
        let Some((one, other)) = both else { continue };
        let rgb = |rgba: Rgba| rgba[..3].to_vec();
        let share = |rgba: Rgba| rgba[3..].to_vec();
        changes.push((color, [one, other].map(rgb), Write::Rgb));
        changes.push((opacity, [one, other].map(share), Write::Numbers));
    }
    if from.stroke.is_some() {
        let widths = [from.width, to.width].map(|width| Vec::from([width]));
        changes.push(("stroke-width", widths, Write::Numbers));
    }
    changes
}

fn morphing(moving: &Moving, form: &Form, looks: Option<&Looks>, cycle: f64) -> Morphing {
    let morph = &form.morph;
    let of_form = (
        "d",
        [morph.from.clone(), morph.to.clone()],
        Write::Form(&morph.lines),
    );
    let of_look = looks.map(changes_of_the_look).unwrap_or_default();
    let mut made = Morphing {
        attributes: Vec::new(),
        animations: Vec::new(),
    };
    for (name, [at_rest, other], write) in once(of_form).chain(of_look) {
        made.attributes.push((name, write.text(&at_rest)));
        // The form has an animation even when it stays, so that there is one to take its place
        if name != "d" && at_rest == other {
            continue;
        }
        let change = Change::of(name, from_to(&other, &at_rest), write);
        made.animations
            .extend(animations_of(&change, &moving.times, false, cycle));
    }
    made
}

/// Whether what moves a group moves each of its shapes inside the effects of that, and not all at
/// once: a shadow or a filter does not turn with the shapes
fn moved_shape_by_shape(motions: &Motions) -> Vec<bool> {
    let Motions { actors, groups, .. } = motions;
    let mut has_effects = alloc::vec![false; groups.len()];
    let has_an_effect = |actor: &Actor| {
        let style = Style::of(&actor.shape.value);
        let number = |key| style.number(&key, 0.0) != 0.0;
        let has_shadow = style.has(&key::SHADOW_COLOR)
            && [key::SHADOW_BLUR, key::SHADOW_OFFSET_X, key::SHADOW_OFFSET_Y]
                .into_iter()
                .any(number);
        has_shadow || number(key::BLUR) || !actor.filters.is_empty()
    };
    for actor in actors {
        let is_all = actor.shape.reach.is_seen && has_an_effect(actor);
        // The groups with a filter, and those around them
        let mut innermost = actor.around.iter();
        let innermost = innermost.rposition(|at| !groups[*at].filters.is_empty());
        let count = innermost.map_or(0, |at| at + 1);
        let count = if is_all { actor.around.len() } else { count };
        actor.around[..count]
            .iter()
            .for_each(|at| has_effects[*at] = true);
    }
    let turns = |at: &usize| {
        let motion = groups[*at].motion.as_ref();
        motion.is_some_and(|moving| !is_fade(moving) && !moving.is_draw())
    };
    let mut moved = alloc::vec![false; groups.len()];
    for actor in actors {
        let Some(outermost) = actor.around.iter().find(|at| turns(at)) else {
            continue;
        };
        if has_effects[*outermost] {
            let all = actor.around.iter().filter(|at| turns(at));
            all.for_each(|at| moved[*at] = true);
        }
    }
    moved
}

fn path_name(groups: &[Group], actor: &Actor, innermost: usize) -> Vec<u8> {
    let mut name = b"group".to_vec();
    for at in &actor.around {
        name.push(b'-');
        name.extend_from_slice(groups[*at].nest.id.bytes());
        if *at == innermost {
            break;
        }
    }
    name
}

/// `recolors`: for each, whether the colors are changed for the dark theme, or `None` for as drawn.
/// `None` when nothing moves
#[inline(never)]
pub fn animated(
    motions: &mut Motions,
    colors: &mut Colors,
    table: &Table,
    is_loop: bool,
    recolors: &[Option<bool>],
) -> Option<Animated> {
    motions.get_marks_ready();
    let cycle = if is_loop { motions.length().0 } else { 0.0 };
    let Motions { actors, groups, .. } = &*motions;
    let is_moved_apart = moved_shape_by_shape(motions);
    let pens = motions.drawn_by_pens();
    let moving = |at: &usize| {
        let motion = groups[*at].motion.as_ref();
        motion.filter(|moving| !moving.is_draw())
    };
    let of_groups: Vec<Option<Vec<Element>>> = (0..groups.len())
        .map(|at| Some(animation_of(moving(&at)?, cycle)))
        .collect();
    let mut all = Animated {
        has_morphs: false,
        has_filters: false,
        area: [0.0; 4],
        groups: Vec::new(),
        shapes: Vec::new(),
        masks: Vec::new(),
        morphs: Vec::new(),
    };
    for (at, group) in groups.iter().enumerate() {
        let filters = (!group.placed.is_empty()).then(|| {
            let name = path_name(groups, &actors[group.nest.members[0]], at);
            markup_of(&group.placed, &name, cycle)
        });
        all.has_filters |= filters.is_some();
        all.groups.push(OfGroup {
            animations: of_groups[at].clone().filter(|_| !is_moved_apart[at]),
            filters,
        });
    }
    let mut boxes = Vec::new();
    for (at, actor) in actors.iter().enumerate() {
        let Shape { value, reach, .. } = &*actor.shape;
        let own = actor.own.as_deref().filter(|moving| !moving.is_draw());
        let pen = pens[at].as_ref();
        all.morphs.push(match own.map(|own| (own, &own.kind)) {
            Some((own, Kind::Morph(form))) if pen.is_none() => {
                let style = style_of(value);
                let one = |recolor: &Option<bool>| {
                    let looks = form.other.as_ref().map(|other| {
                        let change = |css: &Text| match recolor {
                            Some(to_dark) => color_in(*to_dark, css, false),
                            None => css.clone(),
                        };
                        Looks::of([&style, other], colors, &change)
                    });
                    morphing(own, form, looks.as_ref(), cycle)
                };
                all.has_morphs = true;
                recolors.iter().map(one).collect()
            }
            _ => Vec::new(),
        });
        let marks = actor.marks.as_deref();
        all.masks.push(
            pen.zip(marks)
                .map(|(pen, marks)| masks_of(&actor.shape, marks, pen, cycle)),
        );
        all.has_filters |= !actor.placed.is_empty();
        let (needed, of_shape) = (|| {
            let whole_way = box_of_way(value, reach, motions.ways(at)).filter(|_| reach.is_seen);
            let Some(whole_way) = whole_way else {
                return (reach.drawn.filter(|_| is_counted(&actor.shape)), None);
            };
            let moved = actor.around.iter().rev().filter(|at| is_moved_apart[**at]);
            let inner = moved.clone().filter_map(moving);
            let area = box_of_way(value, reach, own.into_iter().chain(inner));
            let outermost = actor
                .around
                .iter()
                .find(|at| !groups[**at].placed.is_empty());
            let placed = outermost.map_or(&actor.placed, |at| &groups[*at].placed);
            let is_there = own.is_some() || !actor.placed.is_empty() || moved.clone().count() > 0;
            let Some(area) = area.filter(|_| is_there) else {
                return (
                    Some(placed.last().map_or(whole_way, |last| last.area)),
                    None,
                );
            };
            let animation = own.filter(|own| !matches!(own.kind, Kind::Morph(_)));
            let fade = animation.filter(|own| is_fade(own));
            let mut inside: Vec<Vec<Element>> = moved
                .rev()
                .filter_map(|at| of_groups[*at].clone())
                .collect();
            let turn = animation.filter(|own| !is_fade(own));
            inside.extend(turn.map(|own| animation_of(own, cycle)));
            let of_shape = OfShape {
                around: fade.map(|own| animation_of(own, cycle)),
                inside_the_filter: inside,
                filters: markup_of(&actor.placed, actor.shape.id(), cycle),
                area,
            };
            let needed = placed.last().map_or(whole_way, |last| last.area);
            (Some(needed), Some(of_shape))
        })();
        boxes.extend(needed);
        all.shapes.push(of_shape);
    }
    let is_drawn = |masks: &Masks| !masks.markup.is_empty();
    let is_anything = of_groups.iter().any(Option::is_some)
        || all.shapes.iter().any(Option::is_some)
        || all.masks.iter().flatten().any(is_drawn)
        || all.has_filters;
    all.area = export_box(table, boxes.into_iter());
    is_anything.then_some(all)
}

/// Whether the exports have room for the shape
pub fn is_counted(shape: &Shape) -> bool {
    let style = Style::of(&shape.value);
    let has_paint = style.has(&key::FILL_STYLE) || style.has(&key::STROKE_STYLE);
    let has_image = !shape.value.get(&key::IMAGE).is_undefined();
    !shape.reach.is_hidden && (has_paint || has_image)
}

/// The part of the drawing its exports show: the sheet; on an infinite canvas, the box around what
/// is drawn
pub fn export_box(table: &Table, drawn: impl Iterator<Item = Box4>) -> Box4 {
    match table.size {
        Some([width, height]) => [0.0, 0.0, width, height],
        None => with_room(drawn),
    }
}

/// The box around what is drawn of these, as an export of an infinite canvas shows it
pub fn box_around(items: &[Item]) -> Box4 {
    with_room(drawn_boxes(items))
}

pub fn drawn_boxes(items: &[Item]) -> impl Iterator<Item = Box4> {
    let counted = items.iter().filter(|item| is_counted(&item.shape));
    counted.filter_map(|item| item.shape.reach.drawn)
}

/// With room on each side, rounded out to whole units so that an image has the same scale on both axes
fn with_room(drawn: impl Iterator<Item = Box4>) -> Box4 {
    const MARGIN: f64 = 16.0;
    let Some([left, top, right, bottom]) = sides_around(drawn) else {
        return [0.0, 0.0, 1.0, 1.0];
    };
    let (x, y) = (floor(left - MARGIN), floor(top - MARGIN));
    [x, y, ceil(right + MARGIN) - x, ceil(bottom + MARGIN) - y]
}
