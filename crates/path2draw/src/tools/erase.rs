//! The eraser: it removes the shapes that it touches, or only the part of a line that it touches.

use super::cut::{Chain, Piece, Rounded, TURN, chain_of_trace, chains};
use super::hit::{Ends, hits};
use super::patch::{delete, put, text, update};
use crate::geometry::fit::{Point, point};
use crate::geometry::num::{ceil, hypot, sqrt};
use crate::geometry::path::{self, C, L, M, Path, Z};
use crate::paint::Painter;
use crate::paint::order::Ordered;
use crate::scene::history::{Outcome, Store};
use crate::scene::order::z_between;
use crate::scene::reach::outline;
use crate::scene::table::{Shape, Table};
use crate::scene::value::{Key, Object, Text, Value, key};
use alloc::sync::Arc;
use alloc::vec::Vec;

/// A shape that the eraser touched. What it does to it is worked out again only after another touch
struct Target {
    number: u32,
    shape: Arc<Shape>,
    /// What is left of its lines
    left: Vec<Chain>,
    patches: Option<Vec<Value>>,
}

pub struct Eraser {
    radius: f64,
    is_part: bool,
    selected: Vec<Text>,
    last: Option<Point>,
    ordered: Ordered,
    targets: Vec<Target>,
}

impl Eraser {
    /// `is_part`: it erases only what it touches of a line
    pub fn new(radius: f64, is_part: bool, selected: Vec<Text>) -> Self {
        Eraser {
            radius,
            is_part,
            selected,
            last: None,
            ordered: Ordered::default(),
            targets: Vec::new(),
        }
    }

    /// Goes straight on to the point. Whether that touched something more
    pub fn go_to(&mut self, store: &Store, painter: &Painter, to: Point) -> bool {
        let from = self.last.replace(to).unwrap_or(to);
        let length = hypot(to.x - from.x, to.y - from.y);
        // Half a radius at a time, so that a fast move skips nothing
        let steps = ceil(length / (self.radius / 2.0));
        let steps = if steps.is_finite() {
            steps.max(1.0)
        } else {
            1.0
        };
        let now = store.now();
        self.ordered.show(now);
        let mut is_changed = false;
        let seeing = painter.seeing();
        let low = [from.x.min(to.x), from.y.min(to.y)];
        let high = [from.x.max(to.x), from.y.max(to.y)];
        // In this order a shape is cut by all points at once, which comes to the same
        for item in self.ordered.pressable(&self.selected) {
            if seeing.is_none() && item.near.is_far(low, high, self.radius) {
                continue;
            }
            let shape = &item.shape;
            let moved = seeing.as_ref().and_then(|seeing| seeing.shape(item.number));
            let seen = moved.as_ref().unwrap_or(shape);
            if !is_near(seen, self.radius, from, to) || !painter.is_free(shape) {
                continue;
            }
            let has = |key| !shape.value.get(&key).is_undefined();
            let is_whole = !self.is_part || has(key::TEXT) || has(key::IMAGE);
            let has_line = shape.value.get(&key::STYLE).object();
            let has_line =
                has_line.is_some_and(|style| !style.get(&key::STROKE_STYLE).is_undefined());
            if !is_whole && !has_line {
                continue;
            }
            let known = |target: &Target| {
                Arc::ptr_eq(&target.shape, shape) || !self.is_part && target.number == item.number
            };
            let mut at = self.targets.iter().position(known);
            for i in 1..=steps as u32 {
                let t = |from: f64, to: f64| from + (to - from) * i as f64 / steps;
                let on = point(t(from.x, to.x), t(from.y, to.y));
                let spot = [on.x, on.y];
                // A fast move has many points, of which most are far from the shape
                if seeing.is_none() && item.near.is_far(spot, spot, self.radius) {
                    continue;
                }
                let target = match at {
                    Some(_) if is_whole => break,
                    Some(at) => &mut self.targets[at],
                    None => {
                        let ends = if is_whole { Ends::OfStyle } else { Ends::Round };
                        if !hits(seen, ends, spot, self.radius) {
                            continue;
                        }
                        let left = if is_whole {
                            Vec::new()
                        } else {
                            lines_of(shape)
                        };
                        is_changed |= left.is_empty();
                        let patches = match (is_whole, left.is_empty()) {
                            (true, _) => Some(Vec::from([delete(shape)])),
                            (_, true) => None,
                            // Nothing yet
                            _ => Some(Vec::new()),
                        };
                        let is_before = |target: &Target| target.shape.born < shape.born;
                        let place = self.targets.partition_point(is_before);
                        let target = Target {
                            number: item.number,
                            shape: shape.clone(),
                            left,
                            patches,
                        };
                        self.targets.insert(place, target);
                        at = Some(place);
                        &mut self.targets[place]
                    }
                };
                is_changed |= target.cut(on, self.radius);
            }
        }
        is_changed
    }

    /// How many new ids `show` needs
    pub fn missing(&mut self, store: &Store) -> usize {
        let all = self.patches_of(store.now(), |_| true);
        all.iter().filter(|patch| is_nameless(patch)).count()
    }

    /// Shows what the eraser did, as the draft. The new shapes get the ids
    pub fn show(&mut self, store: &Store, painter: &mut Painter, new_ids: Vec<Text>) {
        let mut new_ids = new_ids.into_iter();
        let all = self.targets.iter_mut();
        for patch in all.flat_map(|target| target.patches.iter_mut().flatten()) {
            if is_nameless(patch)
                && let Some(id) = new_ids.next()
                && let Some(shape) = shape_of(patch)
            {
                let mut shape = shape.clone();
                shape.set(key::ID, Value::Text(id));
                *patch = put(shape);
            }
        }
        painter.set_draft(self.patches_of(store.now(), |_| true), Vec::new());
    }

    /// Writes what `show` showed last, without the shapes that someone else holds since, or changed
    /// since a part of them was erased
    pub fn end(&mut self, store: &mut Store, painter: &Painter) -> Outcome {
        let now = store.now();
        let is_part = self.is_part;
        let patches = self.patches_of(now, |shape| {
            let is_same = |now: &&Arc<Shape>| !is_part || core::ptr::eq(&***now, shape);
            let now = store.find(shape.id()).filter(is_same);
            now.is_some_and(|now| painter.is_free(now))
        });
        store.apply(&patches)
    }

    fn patches_of(&mut self, now: &Arc<Table>, is_in: impl Fn(&Shape) -> bool) -> Vec<Value> {
        self.ordered.show(now);
        let ordered = &self.ordered;
        let mut all = Vec::new();
        for Target {
            shape,
            left,
            patches,
            ..
        } in &mut self.targets
        {
            if is_in(shape) {
                let made = || patches_that_leave(left, shape, ordered.z_above(shape));
                all.extend_from_slice(patches.get_or_insert_with(made));
            }
        }
        if !self.is_part {
            // With the form of a morph that is seen, the other one goes
            for [lower, upper] in self.ordered.pairs() {
                let has = |shape: &Shape| {
                    let mut targets = self.targets.iter();
                    targets.any(|target| target.shape.id() == shape.id())
                };
                if has(lower) && !has(upper) && is_in(upper) {
                    all.push(delete(upper));
                }
            }
        }
        all
    }
}

fn shape_of(patch: &Value) -> Option<&Object> {
    patch.object()?.get(&key::SHAPE).object()
}

/// Whether it puts a new shape whose id is still to be made
fn is_nameless(patch: &Value) -> bool {
    shape_of(patch).is_some_and(|shape| shape.get(&key::ID).is(""))
}

impl Target {
    fn cut(&mut self, on: Point, radius: f64) -> bool {
        if self.left.is_empty() {
            return false;
        }
        let value = &self.shape.value;
        let [a, b, c, d, e, f] = self.shape.reach.matrix;
        let size = a * d - b * c;
        let (x, y) = (on.x - e, on.y - f);
        let on = point((d * x - c * y) / size, (a * y - b * x) / size);
        let style = value.get(&key::STYLE).object();
        let width = style.and_then(|style| style.get(&key::LINE_WIDTH).number());
        let radius = radius / sqrt(size.abs()) + width.unwrap_or(1.0) / 2.0;
        let mut left = Vec::with_capacity(self.left.len());
        let mut is_touched = false;
        for chain in &self.left {
            is_touched |= chain.cut(on, radius, &mut left);
        }
        if is_touched {
            self.left = left;
            self.patches = None;
        }
        is_touched
    }
}

/// Whether the way of the eraser may touch the shape
fn is_near(shape: &Shape, radius: f64, from: Point, to: Point) -> bool {
    let Some([x, y, width, height]) = shape.reach.drawn else {
        return false;
    };
    // A tolerance goes farther in the direction in which the transform makes the shape longer
    let [a, b, c, d, ..] = shape.reach.matrix;
    let most = sqrt(a * a + b * b + c * c + d * d) / sqrt((a * d - b * c).abs());
    let by = radius * most.max(1.0);
    !(from.x.max(to.x) + by < x
        || from.x.min(to.x) - by > x + width
        || from.y.max(to.y) + by < y
        || from.y.min(to.y) - by > y + height)
}

fn lines_of(shape: &Shape) -> Vec<Chain> {
    let list = outline(&shape.value);
    if shape.is_stroke() {
        chain_of_trace(&list).into_iter().collect()
    } else {
        chains(&path::without_arcs(&list, TURN))
    }
}

fn without(object: &Object, keys: &[Key]) -> Object {
    let kept = object.properties().iter();
    Object::new(
        kept.filter(|(key, _)| !keys.contains(key))
            .cloned()
            .collect(),
    )
}

const OF_THE_LINE: [Key; 7] = [
    key::STROKE_STYLE,
    key::LINE_WIDTH,
    key::LINE_CAP,
    key::LINE_JOIN,
    key::MITER_LIMIT,
    key::LINE_DASH,
    key::LINE_DASH_OFFSET,
];

fn patches_that_leave(chains: &[Chain], shape: &Shape, above: Option<&[u8]>) -> Vec<Value> {
    let value = &shape.value;
    let empty = Object::default();
    let style = value.get(&key::STYLE).object().unwrap_or(&empty);
    let mut lines = chains
        .iter()
        .filter_map(|chain| geometry_of(chain, shape.is_stroke()))
        .peekable();
    // Each piece would turn into the whole of the other form
    let motion = value.get(&key::MOTION).object();
    let is_morph = motion.is_some_and(|motion| motion.get(&key::TYPE).is("morph"));
    let mut kept = without(value, &[key::PRESSURES]);
    if is_morph {
        kept.remove(&key::MOTION);
    }
    let mut z = shape.z().to_vec();
    let mut one_more = |(key, line): (Key, Value), style: &Object| {
        if let Some(next) = z_between(Some(&z), above) {
            z = next;
        }
        let mut made = kept.clone();
        made.set(key, line);
        made.set(key::STYLE, Value::Object(style.clone()));
        made.set(key::ID, text(""));
        made.set(key::Z, Value::Text(Text::new(&z)));
        put(made)
    };
    if !style.get(&key::FILL_STYLE).is_undefined() && !covers_nothing(shape) {
        let fill = without(style, &OF_THE_LINE);
        let line = without(style, &[key::FILL_STYLE, key::FILL_RULE]);
        let fill = Object::new(Vec::from([(key::STYLE, Value::Object(fill))]));
        let mut all = Vec::from([update(shape, fill)]);
        all.extend(lines.map(|geometry| one_more(geometry, &line)));
        return all;
    }
    let Some(first) = lines.next() else {
        return Vec::from([delete(shape)]);
    };
    let mut all = Vec::new();
    if is_morph && lines.peek().is_some() {
        let mut made = without(value, &[key::PRESSURES, key::MOTION]);
        made.set(first.0, first.1);
        all.push(put(made));
    } else {
        let mut props = Vec::from([first]);
        if !value.get(&key::PRESSURES).is_undefined() {
            props.push((key::PRESSURES, Value::Null));
        }
        all.push(update(shape, Object::new(props)));
    }
    all.extend(lines.map(|geometry| one_more(geometry, style)));
    all
}

/// `None` when nothing is left once it is rounded
fn geometry_of(chain: &Chain, is_stroke: bool) -> Option<(Key, Value)> {
    let as_text = |d: alloc::string::String| Some((key::D, Value::Text(d.as_str().into())));
    let pieces = &chain.pieces;
    let mut path = Path::default();
    if pieces.iter().any(|piece| matches!(piece, Piece::Curve(_))) {
        let start = chain.start();
        path.push(M, &[start.x, start.y]);
        for piece in pieces {
            match piece {
                Piece::Line([_, to]) => path.push(L, &[to.x, to.y]),
                Piece::Curve([_, a, b, to]) => path.push(C, &[a.x, a.y, b.x, b.y, to.x, to.y]),
            }
        }
        if chain.is_closed() {
            path.push(Z, &[]);
        }
        return as_text(path::serialize_relative(&path.list));
    }
    let mut line = Rounded::default();
    line.add(chain.start());
    pieces.iter().for_each(|piece| line.add(piece.end()));
    let points = line.0;
    if points.len() <= 2 {
        return None;
    }
    if is_stroke {
        return Some((key::POINTS, Value::Numbers(points.into())));
    }
    let is_closed = points[..2] == points[points.len() - 2..];
    let count = points.len() / 2 - is_closed as usize;
    for (i, at) in points.as_chunks::<2>().0[..count].iter().enumerate() {
        path.push(if i == 0 { M } else { L }, at);
    }
    if is_closed {
        path.push(Z, &[]);
    }
    as_text(path::serialize(&path.list, 2))
}

/// Whether all points of the shape are on one straight line
fn covers_nothing(shape: &Shape) -> bool {
    const FLAT: f64 = 1e-6;
    let chains = lines_of(shape);
    let points = || {
        let pieces = chains.iter().flat_map(|chain| &chain.pieces);
        pieces.flat_map(|piece| piece.points().iter().copied())
    };
    let Some(origin) = points().next() else {
        return true;
    };
    let mut far = point(0.0, 0.0);
    for at in points() {
        if (at - origin).len() > far.len() {
            far = at - origin;
        }
    }
    let length = far.len();
    let is_on_it = |at: Point| {
        let to = at - origin;
        (far.x * to.y - far.y * to.x).abs() / length <= FLAT
    };
    length == 0.0 || points().all(is_on_it)
}
