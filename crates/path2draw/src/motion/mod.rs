//! How the shapes of a drawing move, and what of them is there at a time.

pub mod filter;
pub mod frame;
pub mod lines;
pub mod look;
pub mod morph;
pub mod pen;
pub mod times;

use crate::geometry::{Box4, path};
use crate::paint::order::{Item, Morph as Pair, Ordered};
use crate::scene::reach::{
    Reach, matrix_of, multiply, outline, path_box_of, scale_of, with_effects, without_effects,
};
use crate::scene::table::Shape;
use crate::scene::value::{Key, Object, Text, Value, key};
use alloc::sync::Arc;
use alloc::vec::Vec;
use filter::{Filter, Placed};
use look::{Colors, Looks};
use morph::{Morph, morph_between};
use pen::Mark;
use times::{LINEAR, Repeat, Times, To};

/// Left, top, right and bottom
pub(crate) type Sides = [f64; 4];

/// What a shape turns into
#[derive(Clone, Debug)]
pub struct Form {
    pub morph: Morph,
    pub d: Text,
    /// Without them only the form changes
    pub looks: Option<Looks>,
    /// The style of the other form, with its line in the units of this one
    pub other: Option<Object>,
    /// Around the other form as it is drawn
    drawn: Option<Box4>,
}

#[derive(Clone, Debug)]
pub enum Kind {
    Move([f64; 2]),
    /// In turns
    Rotate(f64),
    Scale(f64),
    Fade,
    Blink,
    Draw {
        is_together: bool,
    },
    Morph(Arc<Form>),
    /// The morph of a group that does not have exactly two forms. It has its time, and changes nothing
    Nothing,
}

#[derive(Clone, Debug)]
pub struct Moving {
    pub kind: Kind,
    pub times: Times,
    pub middle: [f64; 2],
}

impl Moving {
    /// A morph is made elsewhere
    fn of(motion: &Object, [x, y, width, height]: Box4) -> Option<Self> {
        let number = |key| motion.get(&key).number().unwrap_or(0.0);
        let kind = motion.get(&key::TYPE).text()?;
        let kind = match kind.bytes() {
            b"move" => Kind::Move([number(key::X), number(key::Y)]),
            b"rotate" => Kind::Rotate(number(key::TURNS)),
            b"scale" => Kind::Scale(number(key::SCALE)),
            b"fade" => Kind::Fade,
            b"blink" => Kind::Blink,
            b"draw" => Kind::Draw {
                is_together: motion.get(&key::ORDER).is("together"),
            },
            b"morph" => Kind::Nothing,
            _ => return None,
        };
        Some(Moving {
            times: match kind {
                Kind::Draw { .. } => Times::of(motion, To::In, LINEAR),
                _ => Times::eased(motion, To::In),
            },
            kind,
            middle: [x + width / 2.0, y + height / 2.0],
        })
    }

    pub fn is_draw(&self) -> bool {
        matches!(self.kind, Kind::Draw { .. })
    }
}

/// A shape as it plays. Of a morph of a group it is the lower one
pub struct Actor {
    pub number: u32,
    pub shape: Arc<Shape>,
    /// The other form of a morph of a group, and the id of the group
    upper: Option<(Arc<Shape>, Text)>,
    pub own: Option<Arc<Moving>>,
    pub filters: Vec<Filter>,
    /// Its groups, from the outermost in
    pub around: Vec<usize>,
    pub marks: Option<Arc<Vec<Mark>>>,
    pub placed: Vec<Placed>,
}

/// A group of shapes, by the places of those
#[derive(Clone)]
pub struct Nest {
    around: Option<usize>,
    pub id: Text,
    pub depth: usize,
    /// From the lowest
    pub members: Vec<usize>,
}

/// The groups of these shapes, each before those inside it, and of each shape its groups from the
/// outermost in
pub(crate) fn nests_of<'a>(
    shapes: impl Iterator<Item = &'a Shape>,
) -> (Vec<Nest>, Vec<Vec<usize>>) {
    let mut nests: Vec<Nest> = Vec::new();
    let paths = shapes.enumerate().map(|(at, shape)| {
        let path = shape.value.get(&key::GROUPS).items().unwrap_or_default();
        let mut places = Vec::with_capacity(path.len());
        for id in path.iter().filter_map(Value::text) {
            let around = places.last().copied();
            let is_it = |nest: &Nest| nest.around == around && nest.id == *id;
            // Shapes of a group are mostly beside each other
            let place = nests.iter().rposition(is_it).unwrap_or_else(|| {
                nests.push(Nest {
                    around,
                    id: id.clone(),
                    depth: places.len(),
                    members: Vec::new(),
                });
                nests.len() - 1
            });
            nests[place].members.push(at);
            places.push(place);
        }
        places
    });
    let paths = paths.collect();
    (nests, paths)
}

pub struct Group {
    pub nest: Nest,
    pub motion: Option<Moving>,
    pub filters: Vec<Filter>,
    pub placed: Vec<Placed>,
}

/// The motions of a version of a drawing
#[derive(Default)]
pub struct Motions {
    /// From the lowest
    pub actors: Vec<Actor>,
    pub groups: Vec<Group>,
    /// By the numbers of the shapes
    places: Vec<Option<usize>>,
}

fn sides_of([x, y, width, height]: Box4) -> Sides {
    [x, y, x + width, y + height]
}

fn box_of([left, top, right, bottom]: Sides) -> Box4 {
    [left, top, right - left, bottom - top]
}

fn both(a: Sides, b: Sides) -> Sides {
    [
        a[0].min(b[0]),
        a[1].min(b[1]),
        a[2].max(b[2]),
        a[3].max(b[3]),
    ]
}

pub(crate) fn box_around(boxes: impl IntoIterator<Item = Box4>) -> Option<Box4> {
    sides_around(boxes).map(box_of)
}

/// Left, top, right and bottom around all
pub(crate) fn sides_around(boxes: impl IntoIterator<Item = Box4>) -> Option<Sides> {
    boxes.into_iter().map(sides_of).reduce(both)
}

fn has(shape: &Shape, key: Key) -> bool {
    !shape.value.get(&key).is_undefined()
}

fn with(shape: &Object, d: &Text, style: Option<Object>) -> Object {
    let mut next = shape.clone();
    next.set(key::D, Value::Text(d.clone()));
    if let Some(style) = style {
        next.set(key::STYLE, Value::Object(style));
    }
    next
}

pub(crate) fn style_of(shape: &Object) -> Object {
    let style = shape.get(&key::STYLE).object();
    style.cloned().unwrap_or_default()
}

/// The shape in the form `d`, which has the style `other` or that of the shape
fn form_of(shape: &Object, d: &Text, other: Option<&Object>, colors: &mut Colors) -> Option<Form> {
    let style = style_of(shape);
    let own = shape.get(&key::D).text()?;
    let is_filled = [Some(&style), other]
        .into_iter()
        .flatten()
        .any(|style| !style.get(&key::FILL_STYLE).is_undefined());
    let morph = morph_between(own.bytes(), d.bytes(), is_filled)?;
    let looks = other.map(|other| Looks::of([&style, other], colors, &Text::clone));
    let end = with(shape, d, looks.map(|looks| looks.style(&style, 1.0)));
    Some(Form {
        drawn: without_effects(&end, &Reach::of(&end, None)),
        morph,
        d: d.clone(),
        looks,
        other: other.cloned(),
    })
}

/// The form and the look of the upper shape of a pair in the units of the lower one
fn upper_form(lower: &Shape, upper: &Shape, colors: &mut Colors) -> Option<Form> {
    const LEAST_AREA: f64 = 1e-12;
    let [a, b, c, d, e, f] = *matrix_of(&lower.value);
    let size = a * d - b * c;
    if !size.is_finite() || size.abs() < LEAST_AREA {
        return None;
    }
    let to_lower = [
        d / size,
        -b / size,
        -c / size,
        a / size,
        (c * f - d * e) / size,
        (b * e - a * f) / size,
    ];
    let between = multiply(&to_lower, matrix_of(&upper.value));
    let list = path::transform(&outline(&upper.value), &between);
    let d = Text::new(path::serialize(&list, 2).as_bytes());
    let mut style = style_of(&upper.value);
    let width = style.get(&key::LINE_WIDTH).number().unwrap_or(1.0);
    style.set(key::LINE_WIDTH, Value::Number(width * scale_of(&between)));
    form_of(&lower.value, &d, Some(&style), colors)
}

impl Actor {
    fn new(item: &Item, upper: Option<(Arc<Shape>, &Pair)>, colors: &mut Colors) -> Self {
        let Item { number, shape, .. } = item;
        let value = &shape.value;
        let is_drawn = shape.reach.is_seen && shape.reach.path.is_some();
        let motion = value.get(&key::MOTION).object();
        let morph = |motion: &Object, form: Option<Form>| {
            let area = path_box_of(value, &shape.reach)?;
            Some(Moving {
                kind: Kind::Morph(Arc::new(form?)),
                times: Times::eased(motion, To::Out),
                middle: [area[0] + area[2] / 2.0, area[1] + area[3] / 2.0],
            })
        };
        let own = if !is_drawn {
            None
        } else if let Some((upper, pair)) = &upper {
            morph(&pair.motion, upper_form(shape, upper, colors))
        } else {
            motion.and_then(|motion| match motion.get(&key::D).text() {
                Some(d) if motion.get(&key::TYPE).is("morph") => {
                    morph(motion, form_of(value, d, None, colors))
                }
                _ => Moving::of(motion, path_box_of(value, &shape.reach)?),
            })
        };
        Actor {
            number: *number,
            shape: shape.clone(),
            upper: upper.map(|(upper, pair)| (upper, pair.group.clone())),
            own: own.map(Arc::new),
            filters: if is_drawn {
                Filter::all_of(value.get(&key::FILTER))
            } else {
                Vec::new()
            },
            around: Vec::new(),
            marks: None,
            placed: Vec::new(),
        }
    }

    /// As it was before, when the shapes are the same
    fn from(before: &Actor) -> Self {
        Actor {
            number: before.number,
            shape: before.shape.clone(),
            upper: before.upper.clone(),
            own: before.own.clone(),
            filters: before.filters.clone(),
            around: Vec::new(),
            marks: before.marks.clone(),
            placed: Vec::new(),
        }
    }

    fn is_of(&self, item: &Item, upper: Option<&(Arc<Shape>, &Pair)>) -> bool {
        let is_same_upper = match (&self.upper, upper) {
            (None, None) => true,
            // The motion is in one of both shapes
            (Some((own, group)), Some((upper, pair))) => {
                Arc::ptr_eq(own, upper) && *group == pair.group
            }
            _ => false,
        };
        is_same_upper && Arc::ptr_eq(&self.shape, &item.shape)
    }

    pub fn is_drawn(&self) -> bool {
        self.shape.reach.is_seen && self.shape.reach.path.is_some()
    }

    /// What the shape has for one of its groups
    fn of_group(&self, key: &Key, id: &Text) -> Option<Value> {
        let is_the_morph = self.upper.as_ref().is_some_and(|(_, group)| group == id);
        if is_the_morph && *key == key::GROUP_MOTIONS {
            return None;
        }
        let upper = self.upper.as_ref().map(|(upper, _)| upper);
        [Some(&self.shape), upper]
            .into_iter()
            .flatten()
            .find_map(|shape| {
                let all = shape.value.get(key).object()?.properties().iter();
                let own = all.filter(|(own, _)| own.bytes() == id.bytes());
                own.map(|(_, value)| value.clone()).next()
            })
    }

    fn has_id(&self, id: &Text) -> bool {
        self.shape.id() == id.bytes()
    }

    fn is_held(&self, held: &[Text]) -> bool {
        let is_upper = |id: &Text| {
            let upper = self.upper.as_ref();
            upper.is_some_and(|(upper, _)| upper.id() == id.bytes())
        };
        held.iter().any(|id| self.has_id(id) || is_upper(id))
    }

    /// Whether the own motion is asked for by this id: a morph of a group by that of the group
    fn moves_by(&self, id: &Text) -> bool {
        match &self.upper {
            Some((_, group)) => group == id,
            None => self.has_id(id),
        }
    }
}

fn whole_way(sides: Sides, moving: &Moving) -> Sides {
    let [left, top, right, bottom] = sides;
    let [middle_x, middle_y] = moving.middle;
    match &moving.kind {
        Kind::Morph(form) => form.drawn.map_or(sides, |end| both(sides, sides_of(end))),
        Kind::Move([x, y]) => [
            left + x.min(0.0),
            top + y.min(0.0),
            right + x.max(0.0),
            bottom + y.max(0.0),
        ],
        Kind::Scale(scale) => {
            let scaled = |scale: f64| {
                let to = |side: f64, middle: f64| middle + (side - middle) * scale;
                let [x, other_x] = [to(left, middle_x), to(right, middle_x)];
                let [y, other_y] = [to(top, middle_y), to(bottom, middle_y)];
                [x, y, other_x, other_y]
            };
            both(scaled(scale.max(1.0)), scaled(scale.min(1.0)))
        }
        Kind::Rotate(_) => {
            let reach = crate::geometry::num::hypot(
                (middle_x - left).max(right - middle_x),
                (middle_y - top).max(bottom - middle_y),
            );
            [
                middle_x - reach,
                middle_y - reach,
                middle_x + reach,
                middle_y + reach,
            ]
        }
        _ => sides,
    }
}

/// The box around all that a shape is on its way, from the innermost motion out
pub(crate) fn box_of_way<'a>(
    value: &Object,
    reach: &Reach,
    innermost_first: impl Iterator<Item = &'a Moving>,
) -> Option<Box4> {
    let sides = sides_of(without_effects(value, reach)?);
    let way = innermost_first.fold(sides, whole_way);
    Some(with_effects(
        box_of(way),
        &crate::scene::reach::Style::of(value),
    ))
}

impl Motions {
    /// `before`: of another version, whose shapes may be the same
    #[inline(never)]
    pub fn new(ordered: &Ordered, before: &Motions, colors: &mut Colors) -> Self {
        let items = ordered.items();
        let mut actors: Vec<Actor> = Vec::with_capacity(items.len());
        let mut places = Vec::new();
        for (at, item) in items.iter().enumerate() {
            if ordered.morphs().iter().any(|pair| pair.upper == at) {
                continue;
            }
            let pair = ordered.morphs().iter().find(|pair| pair.lower == at);
            let upper = pair.map(|pair| (items[pair.upper].shape.clone(), pair));
            let number = item.number as usize;
            if places.len() <= number {
                places.resize(number + 1, None);
            }
            places[number] = Some(actors.len());
            let known = before.actor(item.number);
            let known = known.filter(|actor| actor.is_of(item, upper.as_ref()));
            actors.push(match known {
                Some(known) => Actor::from(known),
                None => Actor::new(item, upper, colors),
            });
        }
        let mut motions = Motions {
            actors,
            groups: Vec::new(),
            places,
        };
        motions.find_groups(items);
        motions.place_filters();
        motions
    }

    fn actor(&self, number: u32) -> Option<&Actor> {
        Some(&self.actors[self.place(number)?])
    }

    pub fn place(&self, number: u32) -> Option<usize> {
        *self.places.get(number as usize)?
    }

    fn find_groups(&mut self, items: &[Item]) {
        let of_groups = [key::GROUP_MOTIONS, key::GROUP_FILTERS];
        let is_moving = |item: &Item| of_groups.iter().any(|key| has(&item.shape, key.clone()));
        if !items.iter().any(is_moving) {
            return;
        }
        let (nests, paths) = nests_of(self.actors.iter().map(|actor| &*actor.shape));
        for (actor, path) in self.actors.iter_mut().zip(paths) {
            actor.around = path;
        }
        let actors = &self.actors;
        let groups = nests.into_iter().map(|nest| {
            let members = || nest.members.iter().map(|at| &actors[*at]);
            let of_group = |key| members().find_map(|actor| actor.of_group(&key, &nest.id));
            let motion = of_group(key::GROUP_MOTIONS);
            let filters = of_group(key::GROUP_FILTERS);
            let motion = motion.as_ref().and_then(Value::object).and_then(|motion| {
                let drawn = members().filter(|actor| actor.shape.reach.is_seen);
                let boxes = drawn.filter_map(|one| path_box_of(&one.shape.value, &one.shape.reach));
                Moving::of(motion, box_around(boxes)?)
            });
            let filters = filters.filter(|_| members().any(Actor::is_drawn));
            Group {
                motion,
                filters: filters.map_or_else(Vec::new, |filters| Filter::all_of(&filters)),
                placed: Vec::new(),
                nest,
            }
        });
        self.groups = groups.collect();
    }

    /// The motions of the groups around a shape and its own, from the innermost
    pub(crate) fn ways(&self, actor: usize) -> impl Iterator<Item = &Moving> {
        let Actor { own, around, .. } = &self.actors[actor];
        let groups = around.iter().rev();
        let groups = groups.filter_map(|group| self.groups[*group].motion.as_ref());
        own.as_deref().into_iter().chain(groups)
    }

    /// The filters are in a box around the whole way of the shapes, so that those move below its
    /// bands and squares, which do not move with them
    fn place_filters(&mut self) {
        let is_needed = self.actors.iter().any(|actor| !actor.filters.is_empty())
            || self.groups.iter().any(|group| !group.filters.is_empty());
        if !is_needed {
            return;
        }
        // The box of each shape at rest, and the one in which its innermost filters leave it
        let mut boxes: Vec<Option<[Box4; 2]>> = Vec::new();
        for at in 0..self.actors.len() {
            let Shape { value, reach, .. } = &*self.actors[at].shape;
            let found = (|| {
                let at_rest = reach.drawn.filter(|_| reach.is_seen)?;
                let way = box_of_way(value, reach, self.ways(at))?;
                let placed = filter::place(&self.actors[at].filters, way, at_rest[3]);
                let area = placed.last().map_or(way, |last| last.area);
                Some((placed, [at_rest, area]))
            })();
            let (placed, both) = found.unzip();
            self.actors[at].placed = placed.unwrap_or_default();
            boxes.push(both);
        }
        // A group comes before those inside it, which are done first
        for group in self.groups.iter_mut().rev() {
            if group.filters.is_empty() {
                continue;
            }
            let members = || group.nest.members.iter().filter_map(|at| boxes[*at]);
            let (Some(at_rest), Some(drawn)) = (
                box_around(members().map(|[at_rest, _]| at_rest)),
                box_around(members().map(|[_, drawn]| drawn)),
            ) else {
                continue;
            };
            group.placed = filter::place(&group.filters, drawn, at_rest[3]);
            if let Some(last) = group.placed.last() {
                for at in &group.nest.members {
                    if let Some([_, area]) = &mut boxes[*at] {
                        *area = last.area;
                    }
                }
            }
        }
    }

    fn times(&self) -> impl Iterator<Item = (Entry, &Times)> {
        let actors = self.actors.iter().enumerate().flat_map(|(at, actor)| {
            let own = actor.own.iter().map(|moving| &moving.times);
            let filters = actor.filters.iter().map(|filter| &filter.times);
            own.map(move |times| (Entry::Shape(at), times))
                .chain(filters.map(move |times| (Entry::FilterOfShape(at), times)))
        });
        let groups = self.groups.iter().enumerate().flat_map(|(at, group)| {
            let motion = group.motion.iter().map(|moving| &moving.times);
            let filters = group.filters.iter().map(|filter| &filter.times);
            motion
                .chain(filters)
                .map(move |times| (Entry::Group(at), times))
        });
        actors.chain(groups)
    }

    /// Whether this is what is asked for by an id. Without one, everything is
    fn is_asked(&self, entry: Entry, only: Option<&Text>) -> bool {
        let Some(id) = only else { return true };
        match entry {
            Entry::Shape(at) => self.actors[at].moves_by(id),
            Entry::FilterOfShape(at) => self.actors[at].has_id(id),
            Entry::Group(at) => {
                self.groups[at].nest.id == *id && !self.actors.iter().any(|actor| actor.has_id(id))
            }
        }
    }

    /// The seconds until all that plays once has ended, and whether something goes on
    pub fn length(&self) -> (f64, bool) {
        let mut length = (0.0_f64, false);
        for (_, times) in self.times() {
            match times.repeat {
                Repeat::Once => length.0 = length.0.max(times.whole_round()),
                _ => length.1 = true,
            }
        }
        length
    }

    /// The seconds of one round of what is asked for
    pub fn round(&self, only: Option<&Text>) -> f64 {
        let asked = self
            .times()
            .filter(|(entry, _)| self.is_asked(*entry, only));
        asked.fold(0.0, |most, (_, times)| most.max(times.whole_round()))
    }

    /// Whether something plays while the shapes with these ids are at rest
    pub fn is_moving(&self, only: Option<&Text>, held: &[Text]) -> bool {
        let resting = Resting::new(self, held);
        self.times()
            .any(|(entry, _)| self.is_asked(entry, only) && !resting.is(entry))
    }
}

/// What has times of its own. Those of a group are for its motion and its filters
#[derive(Clone, Copy)]
pub(crate) enum Entry {
    Shape(usize),
    FilterOfShape(usize),
    Group(usize),
}

/// The shapes that are at rest while the others move, and the groups they are in
pub(crate) struct Resting {
    actors: Vec<bool>,
    groups: Vec<bool>,
}

impl Resting {
    fn new(motions: &Motions, held: &[Text]) -> Self {
        let mut groups = alloc::vec![false; motions.groups.len()];
        let rests = |actor: &Actor| {
            let is_held = actor.is_held(held);
            if is_held {
                actor.around.iter().for_each(|at| groups[*at] = true);
            }
            is_held
        };
        let actors = if held.is_empty() {
            alloc::vec![false; motions.actors.len()]
        } else {
            motions.actors.iter().map(rests).collect()
        };
        Resting { actors, groups }
    }

    fn is(&self, entry: Entry) -> bool {
        match entry {
            Entry::Shape(at) | Entry::FilterOfShape(at) => self.actors[at],
            Entry::Group(at) => self.groups[at],
        }
    }
}
