//! A drawing as an SVG (within the SVG 1.1 feature set), which is meant to look as on a canvas:
//!
//! - `globalAlpha` becomes `fill-opacity` / `stroke-opacity` (a canvas applies it to the fill and to
//!   the line; `opacity` would change how overlaps look)
//! - Neighboring shapes of a group are in a `<g>` without attributes; a group that another shape lies
//!   between is several
//! - The shadow, the blur and the image colors are one `<filter>` for the shape
//! - The values of a line are always written out (`miterLimit` is 10 on a canvas and 4 in an SVG)

use super::element::{Element, escape, link_to, number};
use super::filter::Markup;
use super::motions::{Animated, Morphing, OfShape, animated, export_box, is_counted};
use super::theme::{color_in, is_dark};
use crate::geometry::{Box4, path};
use crate::motion::look::Colors;
use crate::motion::pen::text_lines;
use crate::motion::{Motions, nests_of};
use crate::paint::order::Ordered;
use crate::scene::reach::{IDENTITY, Style, matrix_of, outline};
use crate::scene::table::{Shape, Table};
use crate::scene::value::{Key, Object, Text, key};
use alloc::sync::Arc;
use alloc::vec::Vec;
use core::cell::Cell;

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Theme {
    Light,
    Dark,
    /// As the one who looks at it has it
    Auto,
}

#[derive(Clone, Debug)]
pub struct Options {
    /// The decimals of numbers, up to 20. Those of a path are as they are
    pub precision: u32,
    /// Which background the colors are for. Without one they are as drawn
    pub theme: Option<Theme>,
    pub has_background: bool,
    /// The drawing plays, and starts again at its end or not. Without it, it is at rest
    pub plays: Option<bool>,
}

/// The class of each element with an animation in it, which stops it for those who asked for less
/// motion
pub const MOVING: &str = "p2d-moving";
/// The classes of a shape that turns into another, and of the same shape at rest, which is hidden
const MORPHING: &str = "p2d-morphing";
const AT_REST_CLASS: &str = "p2d-at-rest";

/// An animation does not stop by itself for a person who asked for less motion, but `!important` goes
/// before it. `scale(1)` and not `none`, with which WebKit would take the animated attribute
const AT_REST: &str = "@media (prefers-reduced-motion:reduce){.p2d-moving{transform:scale(1)!important;opacity:1!important;stroke-dashoffset:0!important}}";
/// CSS cannot put the `d` back in Safari, so the shape at rest is there too, and takes its place
const AT_REST_OF_A_MORPH: &str = "@media (prefers-reduced-motion:reduce){.p2d-morphing{display:none!important}.p2d-at-rest{display:inline!important}}";
/// An animation that puts a filter on gives way to this
const AT_REST_OF_A_FILTER: &str =
    "@media (prefers-reduced-motion:reduce){.p2d-moving{filter:none!important}}";

pub(super) fn word_of(style: &Style, key: &Key, without: &str) -> Vec<u8> {
    let word = style.get(key).text().map(Text::bytes);
    word.unwrap_or(without.as_bytes()).to_vec()
}

/// The colors of an element for its attributes: as drawn, or for the other theme. With `Auto` the
/// attribute is the color as drawn, for a program that reads no CSS, and a class of the element
/// changes it in the other theme
struct Tints {
    theme: Option<Theme>,
    /// Whether the drawing was made for the dark theme
    is_dark: bool,
    /// By the name of the class
    rules: Vec<(Vec<u8>, Vec<u8>)>,
    classes: Vec<Vec<u8>>,
}

impl Tints {
    fn is_as_drawn(&self) -> bool {
        let own = if self.is_dark {
            Theme::Dark
        } else {
            Theme::Light
        };
        self.theme.is_none_or(|theme| theme == own)
    }

    fn other(&self) -> &'static [u8] {
        if self.is_dark { b"light" } else { b"dark" }
    }

    fn rule(&mut self, class: &[u8], rule: Vec<u8>) {
        if !self.rules.iter().any(|(own, _)| own == class) {
            self.rules.push((class.to_vec(), rule));
        }
    }

    fn paint(&mut self, attribute: &str, color: &Text, is_background: bool) -> Vec<u8> {
        if self.is_as_drawn() {
            return color.bytes().to_vec();
        }
        let changed = color_in(!self.is_dark, color, is_background);
        if self.theme != Some(Theme::Auto) {
            return changed.bytes().to_vec();
        }
        if changed != *color {
            // Made of the color alone, so that several SVGs in one page can have the same class
            let attribute = attribute.as_bytes();
            let word = changed.bytes();
            let word = word.strip_prefix(b"#").unwrap_or(word);
            let class = [b"p2d-", self.other(), b"-", attribute, b"-", word].concat();
            let selector = escape(&class);
            let rule = [
                b".",
                &selector[..],
                b"{",
                attribute,
                b":",
                changed.bytes(),
                b"}",
            ];
            self.rule(&class, rule.concat());
            self.classes.push(class);
        }
        color.bytes().to_vec()
    }

    /// The `class` for what `paint` gave since the last call, so it is the last attribute
    fn class_names(&mut self) -> Option<Vec<u8>> {
        let classes = core::mem::take(&mut self.classes);
        (!classes.is_empty()).then(|| classes.join(&b' '))
    }

    /// How to change a color: with `Auto`, for the theme it was drawn for and for the other
    fn versions(&self) -> Vec<Option<bool>> {
        let other = Some(!self.is_dark);
        match self.theme {
            Some(Theme::Auto) => Vec::from([None, other]),
            _ if self.is_as_drawn() => Vec::from([None]),
            _ => Vec::from([other]),
        }
    }

    /// Shows an element in one of the themes only. Without CSS, it is the one it was drawn for
    fn only_in(&mut self, is_other: bool, one: &mut Element) {
        let class = if is_other != self.is_dark {
            "p2d-only-dark"
        } else {
            "p2d-only-light"
        };
        let display = if is_other { "inline" } else { "none" };
        let rule = [".", class, "{display:", display, "}"].concat();
        self.rule(class.as_bytes(), rule.into_bytes());
        one.add_class(class);
        if is_other {
            one.set("display", b"none".to_vec());
        }
    }

    fn css(&self) -> Vec<u8> {
        if self.rules.is_empty() {
            return Vec::new();
        }
        let rules: Vec<&[u8]> = self.rules.iter().map(|(_, rule)| &rule[..]).collect();
        [
            b"@media (prefers-color-scheme:",
            self.other(),
            b"){",
            &rules.concat(),
            b"}",
        ]
        .concat()
    }
}

/// The paints of a shape, which can be fewer or more than it has
#[derive(Clone)]
struct Paints {
    fill: Option<Text>,
    stroke: Option<Text>,
}

struct Renderer {
    precision: u32,
    /// The first number that is not finite
    wrong: Cell<Option<f64>>,
    tints: Tints,
}

fn animated_by(animations: Option<&[Element]>, content: Vec<Element>) -> Element {
    let group = Element::new("g");
    let Some(animations) = animations else {
        return group.holding(content);
    };
    let all = animations.iter().cloned().chain(content);
    group.with_word("class", MOVING).holding(all.collect())
}

/// The picture with the filters on it, the first one first. Each `<filter>` is there once, also when
/// its group is in parts
fn filtered_by(filters: &[Markup], is_there: bool, picture: Vec<Element>) -> Vec<Element> {
    filters.iter().fold(picture, |inside, markup| {
        let filter = (!is_there).then(|| markup.filter.clone());
        let group = animated_by(Some(&markup.animations), inside);
        filter.into_iter().chain([group]).collect()
    })
}

/// A group that is open: its place, and what is in it so far
struct Open {
    place: usize,
    content: Vec<Element>,
}

/// The groups that are written, and where the next element goes
struct Nesting<'a> {
    body: Vec<Element>,
    /// From the outermost
    open: Vec<Open>,
    animated: Option<&'a Animated>,
    /// The groups whose filters are there
    filtered: Vec<usize>,
}

impl Nesting<'_> {
    fn add(&mut self, element: Element) {
        let inside = self.open.last_mut().map(|open| &mut open.content);
        inside.unwrap_or(&mut self.body).push(element);
    }

    fn go_into(&mut self, path: &[usize]) {
        let same = self.open.iter().zip(path);
        let kept = same.take_while(|(open, at)| open.place == **at).count();
        while self.open.len() > kept
            && let Some(Open { place, content }) = self.open.pop()
        {
            let of_group = self.animated.and_then(|all| all.groups.get(place));
            let filters = of_group.and_then(|group| group.filters.as_deref());
            let is_there = self.filtered.contains(&place);
            if filters.is_some() && !is_there {
                self.filtered.push(place);
            }
            let content = filtered_by(filters.unwrap_or_default(), is_there, content);
            let animations = of_group.and_then(|group| group.animations.as_deref());
            self.add(animated_by(animations, content));
        }
        self.open.extend(path[kept..].iter().map(|place| Open {
            place: *place,
            content: Vec::new(),
        }));
    }
}

impl Renderer {
    fn n(&self, x: f64) -> Vec<u8> {
        if !x.is_finite() && self.wrong.get().is_none() {
            self.wrong.set(Some(x));
        }
        number(x, self.precision)
    }

    fn all(&self, numbers: &[f64]) -> Vec<u8> {
        let texts: Vec<Vec<u8>> = numbers.iter().map(|x| self.n(*x)).collect();
        texts.join(&b' ')
    }

    fn element_of(&mut self, shape: &Object, paints: &Paints, mask: Option<&[u8]>) -> Element {
        let style = Style::of(shape);
        let matrix = matrix_of(shape);
        let placed = |name| {
            let transform =
                (*matrix != IDENTITY).then(|| [&b"matrix("[..], &self.all(matrix), b")"].concat());
            Element::new(name)
                .with_some("transform", transform)
                .with_some("mask", mask.map(<[u8]>::to_vec))
        };
        let alpha = style.number(&key::GLOBAL_ALPHA, 1.0);
        let opacity = (alpha != 1.0).then(|| self.n(alpha));
        let number = |of: &Object, key| of.get(&key).number().unwrap_or(0.0);
        if let Some(image) = shape.get(&key::IMAGE).object() {
            let src = image.get(&key::SRC).text().map(Text::bytes);
            return placed("image")
                .with("href", src.unwrap_or_default().to_vec())
                .with_word("x", "0")
                .with_word("y", "0")
                .with("width", self.n(number(image, key::WIDTH)))
                .with("height", self.n(number(image, key::HEIGHT)))
                .with_word("preserveAspectRatio", "none")
                .with_some("opacity", opacity);
        }
        if let (Some(text), Some(fill)) = (shape.get(&key::TEXT).object(), &paints.fill) {
            let size = number(text, key::SIZE);
            let word = |key| text.get(&key).text().map_or(&b""[..], Text::bytes);
            let lines = text_lines(word(key::VALUE)).into_iter().enumerate();
            let lines = lines.map(|(i, line)| {
                let baseline = size * (12.0 * i as f64 + 9.5) / 10.0;
                Element::new("tspan")
                    .with_word("x", "0")
                    .with("y", self.n(baseline))
                    .saying(line.to_vec())
            });
            let lines: Vec<Element> = lines.collect();
            let element = placed("text");
            let font_size = self.n(size);
            return element
                .with("fill", self.tints.paint("fill", fill, false))
                .with_some("fill-opacity", opacity)
                .with("font-family", word(key::FAMILY).to_vec())
                .with("font-size", font_size)
                .with_word("xml:space", "preserve")
                .with_some("class", self.tints.class_names())
                .holding(lines);
        }
        let d = match shape.get(&key::D).text() {
            Some(d) => d.bytes().to_vec(),
            None => path::serialize_spaced(&outline(shape)).into_bytes(),
        };
        let mut element = placed("path");
        element.attributes.insert(0, ("d", d));
        element = match &paints.fill {
            Some(fill) => element
                .with("fill", self.tints.paint("fill", fill, false))
                .with("fill-rule", word_of(&style, &key::FILL_RULE, "nonzero"))
                .with_some("fill-opacity", opacity.clone()),
            None => element.with_word("fill", "none"),
        };
        if let Some(stroke) = &paints.stroke {
            element = element
                .with("stroke", self.tints.paint("stroke", stroke, false))
                .with("stroke-width", self.n(style.number(&key::LINE_WIDTH, 1.0)))
                .with("stroke-linecap", word_of(&style, &key::LINE_CAP, "butt"))
                .with("stroke-linejoin", word_of(&style, &key::LINE_JOIN, "miter"))
                .with(
                    "stroke-miterlimit",
                    self.n(style.number(&key::MITER_LIMIT, 10.0)),
                );
            let dash = style.get(&key::LINE_DASH).numbers().unwrap_or_default();
            if !dash.is_empty() {
                let offset = style.number(&key::LINE_DASH_OFFSET, 0.0);
                element = element
                    .with("stroke-dasharray", self.all(dash))
                    .with_some("stroke-dashoffset", (offset != 0.0).then(|| self.n(offset)));
            }
            element = element.with_some("stroke-opacity", opacity);
        }
        element.with_some("class", self.tints.class_names())
    }

    fn effects_of(&self, shape: &Shape, area: Option<Box4>) -> Option<Element> {
        let value = &shape.value;
        let style = Style::of(value);
        let soften = |deviation: f64| {
            (deviation != 0.0)
                .then(|| Element::new("feGaussianBlur").with("stdDeviation", self.n(deviation)))
        };
        let mut steps = Vec::new();
        if let Some(image) = value.get(&key::IMAGE).object() {
            steps.extend(color_matrices(image));
        }
        steps.extend(soften(style.number(&key::BLUR, 0.0)));
        let [blur, x, y] = [key::SHADOW_BLUR, key::SHADOW_OFFSET_X, key::SHADOW_OFFSET_Y]
            .map(|key| style.number(&key, 0.0));
        let shadow = style.get(&key::SHADOW_COLOR).text();
        if let Some(color) = shadow.filter(|_| [blur, x, y] != [0.0; 3]) {
            let composite = || Element::new("feComposite");
            steps.push(Element::new("feOffset").with_word("result", "a"));
            steps.extend(soften(blur / 2.0));
            steps.extend([
                Element::new("feOffset")
                    .with("dx", self.n(x))
                    .with("dy", self.n(y))
                    .with_word("result", "b"),
                Element::new("feFlood").with("flood-color", color.bytes().to_vec()),
                composite()
                    .with_word("in2", "b")
                    .with_word("operator", "in")
                    .with_word("result", "c"),
                composite().with_word("in", "a").with_word("in2", "c"),
            ]);
        }
        let [x, y, width, height] = area.filter(|_| !steps.is_empty())?;
        // The font of another device can be wider
        let has_text = !value.get(&key::TEXT).is_undefined();
        let room = if has_text { width } else { 0.0 };
        let filter = Element::new("filter")
            .with("id", effects_name(shape))
            .with_word("filterUnits", "userSpaceOnUse")
            .with("x", self.n(x - room))
            .with("y", self.n(y))
            .with("width", self.n(width + 2.0 * room))
            .with("height", self.n(height))
            .with_word("color-interpolation-filters", "sRGB");
        Some(filter.holding(steps))
    }

    /// The path which the animations change, in each theme that it looks another way in, and hidden
    /// beside it the path at rest
    fn morphs_of(&mut self, shape: &Object, paints: &Paints, morphs: &[Morphing]) -> Vec<Element> {
        let mut pairs = Vec::new();
        for Morphing {
            attributes,
            animations,
        } in morphs
        {
            let mut at_rest = self.element_of(shape, paints, None);
            // It has the attributes of a paint that only the other form has too
            let has = |name| attributes.iter().any(|(own, _)| *own == name);
            let none = |is_there: bool| is_there.then(|| Text::from("none"));
            let all = Paints {
                fill: paints.fill.clone().or_else(|| none(has("fill"))),
                stroke: paints.stroke.clone().or_else(|| none(has("stroke"))),
            };
            let mut path = self.element_of(shape, &all, None);
            // An animation goes before the class that has the color of the other theme
            if has("fill") || has("stroke") {
                path.remove("class");
            }
            for (name, value) in attributes {
                path.set(name, value.clone());
            }
            path.add_class(MORPHING);
            animations.iter().for_each(|one| path.push(one.clone()));
            at_rest.add_class(AT_REST_CLASS);
            at_rest.set("display", b"none".to_vec());
            pairs.push((path, at_rest));
        }
        let mut pairs = pairs.into_iter();
        let (Some((mut path, at_rest)), other) = (pairs.next(), pairs.next()) else {
            return Vec::new();
        };
        let Some((mut other, _)) = other.filter(|(other, _)| *other != path) else {
            return Vec::from([path, at_rest]);
        };
        self.tints.only_in(false, &mut path);
        self.tints.only_in(true, &mut other);
        Vec::from([path, other, at_rest])
    }

    fn content_of(&mut self, at: usize, shape: &Shape, all: Option<&Animated>) -> Vec<Element> {
        let value = &shape.value;
        let style = Style::of(value);
        let paints = Paints {
            fill: style.get(&key::FILL_STYLE).text().cloned(),
            stroke: style.get(&key::STROKE_STYLE).text().cloned(),
        };
        let Some(all) = all else {
            return Vec::from([self.element_of(value, &paints, None)]);
        };
        if !all.morphs[at].is_empty() {
            return self.morphs_of(value, &paints, &all.morphs[at]);
        }
        let Some(masks) = &all.masks[at] else {
            return Vec::from([self.element_of(value, &paints, None)]);
        };
        let is_path = [key::TEXT, key::IMAGE]
            .iter()
            .all(|key| value.get(key).is_undefined());
        let is_line = paints.stroke.is_some() && is_path;
        let mut content = masks.markup.clone();
        if paints.fill.is_some() || !is_line {
            let fill = Paints {
                stroke: None,
                ..paints.clone()
            };
            content.push(self.element_of(value, &fill, Some(&masks.fill)));
        }
        if is_line {
            let line = Paints {
                fill: None,
                ..paints
            };
            content.push(self.element_of(value, &line, Some(&masks.line)));
        }
        content
    }
}

fn effects_name(shape: &Shape) -> Vec<u8> {
    [b"p2d-", shape.id()].concat()
}

/// What changes the colors of an image, one after the other
fn color_matrices(image: &Object) -> impl Iterator<Item = Element> {
    const GRAY: [f64; 5] = [0.0, 0.0, 0.0, 0.0, 0.5];
    const LUMINANCE: [f64; 5] = [0.2126, 0.7152, 0.0722, 0.0, 0.0];
    const SEPIA: [[f64; 5]; 3] = [
        [0.393, 0.769, 0.189, 0.0, 0.0],
        [0.349, 0.686, 0.168, 0.0, 0.0],
        [0.272, 0.534, 0.131, 0.0, 0.0],
    ];
    let number = |key, without| image.get(&key).number().unwrap_or(without);
    let steps = [
        ([LUMINANCE; 3], number(key::GRAYSCALE, 0.0)),
        (SEPIA, number(key::SEPIA, 0.0)),
        ([[0.0; 5]; 3], 1.0 - number(key::BRIGHTNESS, 1.0)),
        ([GRAY; 3], 1.0 - number(key::CONTRAST, 1.0)),
    ];
    let steps = steps.into_iter().filter(|(_, share)| *share != 0.0);
    steps.map(|(toward, share)| {
        let mut text = Vec::new();
        for (i, v) in toward.iter().flatten().enumerate() {
            let own = if i % 6 == 0 { 1.0 - share } else { 0.0 };
            text.extend(number_and_space(v * share + own));
        }
        text.extend_from_slice(b"0 0 0 1 0");
        Element::new("feColorMatrix").with("values", text)
    })
}

fn number_and_space(x: f64) -> Vec<u8> {
    let mut text = number(x, 6);
    text.push(b' ');
    text
}

/// What is to be rendered: the versions of `ordered` and `motions` are those of `table`
pub struct Scene<'a> {
    pub table: &'a Table,
    pub ordered: &'a Ordered,
    pub motions: &'a mut Motions,
    pub colors: &'a mut Colors,
}

/// `Err` has the first number that is not finite. `None` for a drawing that is to play, and in which
/// nothing moves
pub fn render(scene: Scene, options: &Options) -> Result<Option<Element>, f64> {
    let Scene {
        table,
        ordered,
        motions,
        colors,
    } = scene;
    let background = table.background.text();
    let mut renderer = Renderer {
        precision: options.precision,
        wrong: Cell::new(None),
        tints: Tints {
            theme: options.theme,
            is_dark: is_dark(background),
            rules: Vec::new(),
            classes: Vec::new(),
        },
    };
    let (shapes, all): (Vec<Arc<Shape>>, _) = match options.plays {
        Some(is_loop) => {
            let versions = renderer.tints.versions();
            let Some(all) = animated(motions, colors, table, is_loop, &versions) else {
                return Ok(None);
            };
            let actors = motions.actors.iter();
            (actors.map(|actor| actor.shape.clone()).collect(), Some(all))
        }
        None => {
            let seen = ordered.seen(&[]);
            (seen.iter().map(|item| item.shape.clone()).collect(), None)
        }
    };
    let all = all.as_ref();
    let counted = shapes.iter().filter(|shape| is_counted(shape));
    let drawn = counted.filter_map(|shape| shape.reach.drawn);
    let [x, y, width, height] = all.map_or_else(|| export_box(table, drawn), |all| all.area);
    let [w, h] = [width, height].map(|size| renderer.n(size));
    let mut nesting = Nesting {
        body: Vec::new(),
        open: Vec::new(),
        animated: all,
        filtered: Vec::new(),
    };
    if let Some(background) = background.filter(|_| options.has_background) {
        let is_moved = x != 0.0 || y != 0.0;
        let place = |value| is_moved.then(|| renderer.n(value));
        let rect = Element::new("rect")
            .with_some("x", place(x))
            .with_some("y", place(y))
            .with("width", w.clone())
            .with("height", h.clone())
            .with("fill", renderer.tints.paint("fill", background, true))
            .with_some("class", renderer.tints.class_names());
        nesting.add(rect);
    }
    let (nests, paths) = nests_of(shapes.iter().map(|shape| &**shape));
    let is_written = |place: &usize| {
        let of_group = all.and_then(|all| all.groups.get(*place));
        nests[*place].members.len() > 1
            || of_group.is_some_and(|group| group.animations.is_some() || group.filters.is_some())
    };
    for (at, (shape, path)) in shapes.iter().zip(paths).enumerate() {
        if !shape.reach.is_seen {
            continue;
        }
        let path: Vec<usize> = path.into_iter().filter(is_written).collect();
        nesting.go_into(&path);
        let motion: Option<&OfShape> = all.and_then(|all| all.shapes[at].as_ref());
        let area = motion.map_or(shape.reach.drawn, |motion| Some(motion.area));
        let effects = renderer.effects_of(shape, area);
        let mut drawn = renderer.content_of(at, shape, all);
        for animations in motion
            .iter()
            .flat_map(|one| one.inside_the_filter.iter().rev())
        {
            drawn = Vec::from([animated_by(Some(animations), drawn)]);
        }
        // Around the shape, so that the transform of the shape does not turn or stretch its effects
        if let Some(effects) = effects {
            let group = Element::new("g").with("filter", link_to(&effects_name(shape)));
            drawn = Vec::from([effects, group.holding(drawn)]);
        }
        if let Some(motion) = motion {
            drawn = filtered_by(&motion.filters, false, drawn);
            if let Some(animations) = &motion.around {
                drawn = Vec::from([animated_by(Some(animations), drawn)]);
            }
        }
        drawn.into_iter().for_each(|element| nesting.add(element));
    }
    nesting.go_into(&[]);
    let mut body = nesting.body;
    let mut styles = Vec::new();
    if let Some(all) = all {
        styles.extend_from_slice(AT_REST.as_bytes());
        if all.has_morphs {
            styles.extend_from_slice(AT_REST_OF_A_MORPH.as_bytes());
        }
        if all.has_filters {
            styles.extend_from_slice(AT_REST_OF_A_FILTER.as_bytes());
        }
    }
    styles.extend(renderer.tints.css());
    if !styles.is_empty() {
        body.insert(0, Element::new("style").saying(styles));
    }
    let view = [&renderer.n(x)[..], &renderer.n(y), &w, &h].join(&b' ');
    let svg = Element::new("svg")
        .with("width", w)
        .with("height", h)
        .with("viewBox", view)
        .holding(body);
    match renderer.wrong.get() {
        Some(wrong) => Err(wrong),
        None => Ok(Some(svg)),
    }
}
