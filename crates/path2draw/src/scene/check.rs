//! The check of what comes in. It names every fault, where it is and what is right, with the words
//! that `ValidationError` has.

use super::SCHEMA;
use super::order::is_z;
use super::value::{Key, Object, Text, Value, key};
use crate::geometry::num;
use alloc::vec::Vec;

#[derive(Clone, Debug, PartialEq)]
pub struct Issue {
    /// `shapes.a.style.lineWidth`
    pub path: Vec<u8>,
    pub code: &'static str,
    pub message: Vec<u8>,
}

const INVALID_TYPE: &str = "invalid_type";
const INVALID_VALUE: &str = "invalid_value";
const INVALID_FORMAT: &str = "invalid_format";
const OUT_OF_RANGE: &str = "out_of_range";

const ABOVE_0: &str = "a finite number greater than 0";
const AT_LEAST_0: &str = "a finite number of at least 0";
const ANY_NUMBER: &str = "a finite number";
const UP_TO_1: &str = "a number from 0 to 1";

const MOST_GROUPS: usize = 32;
const MOST_OF_COLOR: usize = 200;
const LONGEST_ID: usize = 64;

const FAMILIES: &[&str] = &["sans-serif", "serif", "monospace"];
const FILTERS: &[&str] = &["glitch", "mosaic"];
const WAYS: &[&str] = &["in", "out", "in-out"];
const EASINGS: &[&str] = &["linear", "ease-in", "ease-out", "ease-in-out"];
const REPEATS: &[&str] = &["once", "loop", "alternate"];
const ORDERS: &[&str] = &["sequence", "together"];
const MOTIONS: &[&str] = &["move", "rotate", "scale", "fade", "blink", "draw", "morph"];

const STYLE: &[Key] = &[
    key::FILL_STYLE,
    key::FILL_RULE,
    key::STROKE_STYLE,
    key::LINE_WIDTH,
    key::LINE_CAP,
    key::LINE_JOIN,
    key::MITER_LIMIT,
    key::LINE_DASH,
    key::LINE_DASH_OFFSET,
    key::GLOBAL_ALPHA,
    key::SHADOW_COLOR,
    key::SHADOW_BLUR,
    key::SHADOW_OFFSET_X,
    key::SHADOW_OFFSET_Y,
    key::BLUR,
];
const FILTER: &[Key] = &[
    key::TYPE,
    key::AMOUNT,
    key::TO,
    key::STAY,
    key::DURATION,
    key::DELAY,
    key::REPEAT,
    key::EASING,
];
const IMAGE: &[Key] = &[
    key::SRC,
    key::WIDTH,
    key::HEIGHT,
    key::GRAYSCALE,
    key::SEPIA,
    key::BRIGHTNESS,
    key::CONTRAST,
];
const MOTION: &[Key] = &[
    key::TYPE,
    key::DURATION,
    key::DELAY,
    key::REPEAT,
    key::EASING,
];
/// Of every shape, in the first format too
const SHAPE: &[Key] = &[
    key::ID,
    key::Z,
    key::TRANSFORM,
    key::STYLE,
    key::HIDDEN,
    key::LOCKED,
    key::TYPE,
];
/// Of a path, from the second format on
const PATH: &[Key] = &[
    key::D,
    key::TEXT,
    key::IMAGE,
    key::GROUPS,
    key::MOTION,
    key::GROUP_MOTIONS,
    key::FILTER,
    key::GROUP_FILTERS,
];
const PROPS: &[Key] = &[
    key::Z,
    key::TRANSFORM,
    key::STYLE,
    key::D,
    key::POINTS,
    key::PRESSURES,
    key::HIDDEN,
    key::LOCKED,
    key::TEXT,
    key::IMAGE,
];
const SCENE: &[Key] = &[
    key::SCHEMA,
    key::WIDTH,
    key::HEIGHT,
    key::BACKGROUND,
    key::SHAPES,
];

/// Of each motion, what it has besides `MOTION`
fn amounts_of(motion: &str) -> &'static [Key] {
    match motion {
        "move" => &[key::X, key::Y],
        "rotate" => &[key::TURNS],
        "scale" => &[key::SCALE],
        "fade" => &[key::TO, key::STAY],
        "draw" => &[key::TO, key::STAY, key::ORDER],
        "morph" => &[key::D, key::TO, key::STAY],
        _ => &[],
    }
}

/// What has the motion: a group has both forms of a morph, a shape one and the `d` of the other
#[derive(Clone, Copy, PartialEq)]
enum Of {
    Shape,
    Group,
    TextOrImage,
}

#[derive(Clone, Copy)]
enum Range {
    Any,
    Above0,
    AtLeast0,
    UpTo1,
}

impl Range {
    fn has(self, n: f64) -> bool {
        n.is_finite()
            && match self {
                Range::Any => true,
                Range::Above0 => n > 0.0,
                Range::AtLeast0 => n >= 0.0,
                Range::UpTo1 => (0.0..=1.0).contains(&n),
            }
    }

    fn message(self) -> &'static str {
        match self {
            Range::Any => ANY_NUMBER,
            Range::Above0 => ABOVE_0,
            Range::AtLeast0 => AT_LEAST_0,
            Range::UpTo1 => UP_TO_1,
        }
    }
}

/// Where the check is, and what it found
struct Check {
    path: Vec<u8>,
    issues: Vec<Issue>,
}

pub type Checked = Result<(), Vec<Issue>>;

fn run(path: &[u8], check: impl FnOnce(&mut Check)) -> Checked {
    let mut state = Check {
        path: path.to_vec(),
        issues: Vec::new(),
    };
    check(&mut state);
    if state.issues.is_empty() {
        Ok(())
    } else {
        Err(state.issues)
    }
}

impl Check {
    fn fault(&mut self, code: &'static str, message: &str) {
        self.issues.push(Issue {
            path: self.path.clone(),
            code,
            message: message.as_bytes().to_vec(),
        });
    }

    fn at(&mut self, name: &[u8], check: impl FnOnce(&mut Self)) {
        let length = self.path.len();
        if length > 0 && !name.starts_with(b"[") {
            self.path.push(b'.');
        }
        self.path.extend_from_slice(name);
        check(self);
        self.path.truncate(length);
    }

    fn fault_at(&mut self, key: &Key, code: &'static str, message: &str) {
        self.at(key.bytes(), |c| c.fault(code, message));
    }

    fn only(&mut self, object: &Object, allowed: &[&[Key]]) {
        for (key, _) in object.properties() {
            if !allowed.iter().any(|keys| keys.contains(key)) {
                self.fault_at(key, "unknown_property", "unknown property");
            }
        }
    }

    fn color(&mut self, object: &Object, key: Key) {
        const MESSAGE: &str = "a string of up to 200 characters (a CSS color)";
        match object.get(&key) {
            Value::Undefined => {}
            Value::Text(text) if text.utf16_length() <= MOST_OF_COLOR => {}
            Value::Text(_) => self.fault_at(&key, OUT_OF_RANGE, MESSAGE),
            _ => self.fault_at(&key, INVALID_TYPE, MESSAGE),
        }
    }

    fn number(&mut self, object: &Object, key: Key, range: Range) {
        match object.get(&key) {
            Value::Number(n) if range.has(*n) => {}
            Value::Number(_) => self.fault_at(&key, OUT_OF_RANGE, range.message()),
            _ => self.fault_at(&key, INVALID_TYPE, range.message()),
        }
    }

    fn number_or_none(&mut self, object: &Object, key: Key, range: Range) {
        if !object.get(&key).is_undefined() {
            self.number(object, key, range);
        }
    }

    fn one_of(&mut self, object: &Object, key: Key, values: &[&str]) -> bool {
        let value = object.get(&key);
        let ok = values.iter().any(|one| value.is(one));
        if !ok {
            let message = ["one of ", &values.join(" / ")].concat();
            self.fault_at(&key, INVALID_VALUE, &message);
        }
        ok
    }

    fn one_of_or_none(&mut self, object: &Object, key: Key, values: &[&str]) {
        if !object.get(&key).is_undefined() {
            self.one_of(object, key, values);
        }
    }

    fn id(&mut self, value: &Value) {
        // Names that are not safe as the key of an object
        const FORBIDDEN: [&[u8]; 3] = [b"__proto__", b"constructor", b"prototype"];
        let ok = value.text().is_some_and(|text| {
            let id = text.bytes();
            let is_part = |c: &u8| c.is_ascii_alphanumeric() || matches!(c, b'_' | b'-');
            (1..=LONGEST_ID).contains(&id.len())
                && id.iter().all(is_part)
                && !FORBIDDEN.contains(&id)
        });
        if !ok {
            self.fault(INVALID_FORMAT, "ID must be 1 to 64 characters of letters, digits, _ or - (__proto__ etc. not allowed)");
        }
    }

    fn z(&mut self, object: &Object) {
        let z = object.get(&key::Z).text();
        if !z.is_some_and(|z| is_z(z.bytes())) {
            self.fault_at(
                &key::Z,
                INVALID_FORMAT,
                "z must be a string of 0-9A-Za-z not ending in '0'",
            );
        }
    }

    fn matrix(&mut self, object: &Object) {
        let matrix = object.get(&key::TRANSFORM).numbers();
        if !matrix.is_some_and(|m| m.len() == 6 && m.iter().all(|n| n.is_finite())) {
            self.fault_at(
                &key::TRANSFORM,
                INVALID_VALUE,
                "transform must be an array of 6 finite numbers",
            );
        }
    }

    fn numbers<'a>(&mut self, object: &'a Object, key: Key, range: Range) -> Option<&'a [f64]> {
        let list = object.get(&key).numbers();
        let list = list.filter(|list| list.iter().all(|n| range.has(*n)));
        if list.is_none() {
            let message = match range {
                Range::AtLeast0 => "an array of finite numbers, each at least 0",
                _ => "an array of finite numbers",
            };
            self.fault_at(&key, INVALID_VALUE, message);
        }
        list
    }

    fn style(&mut self, value: &Value) {
        let Some(v) = value.object() else {
            return self.fault(INVALID_TYPE, "style must be an object");
        };
        self.only(v, &[STYLE]);
        self.color(v, key::FILL_STYLE);
        self.color(v, key::STROKE_STYLE);
        self.color(v, key::SHADOW_COLOR);
        self.one_of_or_none(v, key::FILL_RULE, &["nonzero", "evenodd"]);
        self.one_of_or_none(v, key::LINE_CAP, &["butt", "round", "square"]);
        self.one_of_or_none(v, key::LINE_JOIN, &["bevel", "round", "miter"]);
        for (key, range) in [
            (key::LINE_WIDTH, Range::Above0),
            (key::MITER_LIMIT, Range::Above0),
            (key::LINE_DASH_OFFSET, Range::Any),
            (key::SHADOW_OFFSET_X, Range::Any),
            (key::SHADOW_OFFSET_Y, Range::Any),
            (key::SHADOW_BLUR, Range::AtLeast0),
            (key::BLUR, Range::AtLeast0),
            (key::GLOBAL_ALPHA, Range::UpTo1),
        ] {
            self.number_or_none(v, key, range);
        }
        if !v.get(&key::LINE_DASH).is_undefined() {
            self.numbers(v, key::LINE_DASH, Range::AtLeast0);
        }
    }

    fn flags(&mut self, object: &Object, removable: bool) {
        for key in [key::HIDDEN, key::LOCKED] {
            let ok = match object.get(&key) {
                Value::Undefined | Value::Bool(true) => true,
                Value::Null => removable,
                _ => false,
            };
            if !ok {
                let message = if removable {
                    "true or null"
                } else {
                    "true or absent"
                };
                self.fault_at(&key, INVALID_VALUE, message);
            }
        }
    }

    fn text(&mut self, value: &Value) {
        let Some(v) = value.object() else {
            return self.fault(
                INVALID_TYPE,
                "text must be an object: { value, size, family }",
            );
        };
        self.only(v, &[&[key::VALUE, key::SIZE, key::FAMILY]]);
        if v.get(&key::VALUE).text().is_none() {
            self.fault_at(&key::VALUE, INVALID_TYPE, "value must be a string");
        }
        self.number(v, key::SIZE, Range::Above0);
        self.one_of(v, key::FAMILY, FAMILIES);
    }

    fn image(&mut self, value: &Value) {
        let Some(v) = value.object() else {
            return self.fault(
                INVALID_TYPE,
                "image must be an object: { src, width, height }",
            );
        };
        self.only(v, &[IMAGE]);
        if !v.get(&key::SRC).text().is_some_and(is_image_src) {
            self.fault_at(
                &key::SRC,
                INVALID_FORMAT,
                "src must be a base64 data: URL of a PNG, JPEG, WebP or GIF",
            );
        }
        self.number(v, key::WIDTH, Range::Above0);
        self.number(v, key::HEIGHT, Range::Above0);
        self.number_or_none(v, key::GRAYSCALE, Range::UpTo1);
        self.number_or_none(v, key::SEPIA, Range::UpTo1);
        self.number_or_none(v, key::BRIGHTNESS, Range::AtLeast0);
        self.number_or_none(v, key::CONTRAST, Range::AtLeast0);
    }

    fn motion(&mut self, value: &Value, of: Of) {
        let Some(v) = value.object() else {
            return self.fault(
                INVALID_TYPE,
                "motion must be an object: { type, duration, … }",
            );
        };
        if self.one_of(v, key::TYPE, MOTIONS) {
            let kind = v.get(&key::TYPE);
            let name = MOTIONS.iter().find(|name| kind.is(name));
            let amounts = amounts_of(name.unwrap_or(&""));
            self.only(v, &[MOTION, amounts]);
            if kind.is("morph") && of == Of::TextOrImage {
                self.fault_at(
                    &key::TYPE,
                    INVALID_VALUE,
                    "the motion of a text or an image cannot be a morph",
                );
            }
            for amount in amounts {
                match *amount {
                    key::TO if kind.is("fade") => _ = self.one_of(v, key::TO, WAYS),
                    key::TO => self.one_of_or_none(v, key::TO, WAYS),
                    key::ORDER => self.one_of_or_none(v, key::ORDER, ORDERS),
                    key::STAY => self.number_or_none(v, key::STAY, Range::AtLeast0),
                    key::SCALE => self.number(v, key::SCALE, Range::AtLeast0),
                    key::D => self.other_form(v.get(&key::D), of),
                    _ => self.number(v, amount.clone(), Range::Any),
                }
            }
        }
        self.number(v, key::DURATION, Range::Above0);
        self.number_or_none(v, key::DELAY, Range::AtLeast0);
        self.one_of_or_none(v, key::REPEAT, REPEATS);
        self.one_of_or_none(v, key::EASING, EASINGS);
    }

    fn other_form(&mut self, d: &Value, of: Of) {
        if of != Of::Group {
            if d.text().is_none() {
                self.fault_at(&key::D, INVALID_TYPE, "d must be a string");
            }
        } else if !d.is_undefined() {
            self.fault_at(
                &key::D,
                INVALID_VALUE,
                "a group has no d: its two shapes are the two forms",
            );
        }
    }

    fn filters(&mut self, value: &Value) {
        let Some(list) = value.items() else {
            return self.fault(INVALID_TYPE, "filter must be an array: [{ type, … }]");
        };
        if list.is_empty() {
            self.fault(OUT_OF_RANGE, "1 filter or more, or no filter");
        }
        let mut seen: Vec<&Value> = Vec::new();
        for (i, one) in list.iter().enumerate() {
            let mut place = b"[".to_vec();
            num::write(&mut place, i as f64, 0);
            place.push(b']');
            self.at(&place, |c| {
                let Some(v) = one.object() else {
                    return c.fault(INVALID_TYPE, "a filter must be an object: { type, … }");
                };
                c.only(v, &[FILTER]);
                c.one_of(v, key::TYPE, FILTERS);
                let kind = v.get(&key::TYPE);
                if seen.contains(&kind) {
                    c.fault_at(
                        &key::TYPE,
                        INVALID_VALUE,
                        "a filter of this type is there twice",
                    );
                }
                seen.push(kind);
                c.number(v, key::DURATION, Range::Above0);
                c.number_or_none(v, key::AMOUNT, Range::AtLeast0);
                c.number_or_none(v, key::STAY, Range::AtLeast0);
                c.number_or_none(v, key::DELAY, Range::AtLeast0);
                c.one_of_or_none(v, key::TO, WAYS);
                c.one_of_or_none(v, key::REPEAT, REPEATS);
                c.one_of_or_none(v, key::EASING, EASINGS);
            });
        }
    }

    /// An object with something for the id of each group
    fn of_groups(&mut self, shape: &Object, key: Key, what: &str, each: fn(&mut Self, &Value)) {
        let value = shape.get(&key);
        if value.is_undefined() {
            return;
        }
        let name = key.clone();
        let name = str::from_utf8(name.bytes()).unwrap_or_default();
        let groups = shape.get(&key::GROUPS).items().unwrap_or_default();
        self.at(key.bytes(), |c| {
            let Some(v) = value.object() else {
                let message = [name, " must be an object (group id to ", what, ")"].concat();
                return c.fault(INVALID_TYPE, &message);
            };
            if v.properties().is_empty() {
                let message = ["1 ", what, " or more, or no ", name].concat();
                c.fault(OUT_OF_RANGE, &message);
            }
            for (id, one) in v.properties() {
                let is_own = |group: &Value| group.text().is_some_and(|g| g.bytes() == id.bytes());
                c.at(id.bytes(), |c| {
                    if groups.iter().any(is_own) {
                        each(c, one);
                    } else {
                        c.fault(INVALID_VALUE, "the shape is in no group with this id");
                    }
                });
            }
        });
    }

    fn groups(&mut self, value: &Value) {
        let Some(list) = value.items() else {
            return self.fault(INVALID_TYPE, "groups must be an array of ids");
        };
        if !(1..=MOST_GROUPS).contains(&list.len()) {
            self.fault(OUT_OF_RANGE, "1 to 32 ids, or no groups");
        } else if (1..list.len()).any(|i| list[..i].contains(&list[i])) {
            self.fault(INVALID_VALUE, "an id is there twice");
        }
        for id in list.iter() {
            self.id(id);
        }
    }

    fn shape(&mut self, value: &Value, schema: u32) {
        let Some(v) = value.object() else {
            return self.fault(INVALID_TYPE, "a shape must be an object");
        };
        self.at(b"id", |c| c.id(v.get(&key::ID)));
        self.z(v);
        if !v.get(&key::TRANSFORM).is_undefined() {
            self.matrix(v);
        }
        self.at(b"style", |c| c.style(v.get(&key::STYLE)));
        self.flags(v, false);
        let kind = v.get(&key::TYPE);
        if kind.is("path") {
            self.path(v, schema);
        } else if kind.is("stroke") {
            self.stroke(v);
        } else {
            self.fault_at(&key::TYPE, INVALID_VALUE, "type must be 'path' or 'stroke'");
        }
    }

    fn path(&mut self, v: &Object, schema: u32) {
        let own = if schema > 1 { PATH } else { &[key::D] };
        self.only(v, &[SHAPE, own]);
        if v.get(&key::D).text().is_none() {
            self.fault_at(&key::D, INVALID_TYPE, "d must be a string");
        }
        if schema < 2 {
            return;
        }
        let [text, image] = [key::TEXT, key::IMAGE].map(|key| v.get(&key));
        let [has_text, has_image] = [text, image].map(|value| !value.is_undefined());
        if has_text {
            self.at(b"text", |c| c.text(text));
        }
        let groups = v.get(&key::GROUPS);
        if !groups.is_undefined() {
            self.at(b"groups", |c| c.groups(groups));
        }
        let motion = v.get(&key::MOTION);
        if !motion.is_undefined() {
            let of = if has_text || has_image {
                Of::TextOrImage
            } else {
                Of::Shape
            };
            self.at(b"motion", |c| c.motion(motion, of));
        }
        let filter = v.get(&key::FILTER);
        if !filter.is_undefined() {
            self.at(b"filter", |c| c.filters(filter));
        }
        self.of_groups(v, key::GROUP_MOTIONS, "motion", |c, motion| {
            c.motion(motion, Of::Group);
        });
        self.of_groups(v, key::GROUP_FILTERS, "filter", Self::filters);
        if has_image {
            self.at(b"image", |c| {
                c.image(image);
                if has_text {
                    c.fault(INVALID_VALUE, "a shape is a text or an image, not both");
                }
            });
        }
    }

    fn stroke(&mut self, v: &Object) {
        self.only(v, &[SHAPE, &[key::POINTS, key::PRESSURES]]);
        let points = self.numbers(v, key::POINTS, Range::Any);
        if points.is_some_and(|points| points.len() % 2 != 0) {
            self.fault_at(&key::POINTS, INVALID_VALUE, "x, y pairs, so an even count");
        }
        if v.get(&key::PRESSURES).is_undefined() {
            return;
        }
        let pressures = self.numbers(v, key::PRESSURES, Range::AtLeast0);
        if let (Some(points), Some(pressures)) = (points, pressures)
            && pressures.len() * 2 != points.len()
        {
            self.fault_at(
                &key::PRESSURES,
                INVALID_VALUE,
                "same count as the points (points.length / 2)",
            );
        }
    }

    /// Only what `update` is given. That it fits the shape is checked on what becomes of it
    fn props(&mut self, value: &Value) {
        let Some(v) = value.object() else {
            return self.fault(INVALID_TYPE, "props must be an object");
        };
        self.only(v, &[PROPS]);
        self.flags(v, true);
        let given = |key: &Key| !v.get(key).is_undefined();
        let not_null = |key: &Key| given(key) && *v.get(key) != Value::Null;
        if given(&key::Z) {
            self.z(v);
        }
        if not_null(&key::TRANSFORM) {
            self.matrix(v);
        }
        if given(&key::STYLE) {
            self.at(b"style", |c| c.style(v.get(&key::STYLE)));
        }
        if given(&key::D) && v.get(&key::D).text().is_none() {
            self.fault_at(&key::D, INVALID_TYPE, "d must be a string");
        }
        if given(&key::POINTS) {
            self.numbers(v, key::POINTS, Range::Any);
        }
        if not_null(&key::PRESSURES) {
            self.numbers(v, key::PRESSURES, Range::AtLeast0);
        }
        if given(&key::TEXT) {
            self.at(b"text", |c| c.text(v.get(&key::TEXT)));
        }
        if given(&key::IMAGE) {
            self.at(b"image", |c| c.image(v.get(&key::IMAGE)));
        }
    }

    fn scene(&mut self, v: &Object) {
        let schema = match v.get(&key::SCHEMA) {
            Value::Number(1.0) => 1,
            Value::Number(2.0) => {
                self.only(v, &[SCENE, &[key::INFINITE]]);
                SCHEMA
            }
            _ => {
                self.fault_at(&key::SCHEMA, INVALID_VALUE, "schema must be 1 to 2");
                SCHEMA
            }
        };
        if schema == 1 {
            self.only(v, &[SCENE]);
        }
        let infinite = v.get(&key::INFINITE);
        let is_infinite = *infinite == Value::Bool(true);
        if !infinite.is_undefined() && !is_infinite {
            self.fault_at(
                &key::INFINITE,
                INVALID_VALUE,
                "infinite must be true, or left out",
            );
        }
        for side in [key::WIDTH, key::HEIGHT] {
            if !is_infinite {
                self.number(v, side, Range::Above0);
            } else if !v.get(&side).is_undefined() {
                self.fault_at(
                    &side,
                    INVALID_VALUE,
                    "an infinite drawing has no width or height",
                );
            }
        }
        self.color(v, key::BACKGROUND);
        let Some(shapes) = v.get(&key::SHAPES).object() else {
            return self.fault_at(
                &key::SHAPES,
                INVALID_TYPE,
                "shapes must be an object (ID to shape)",
            );
        };
        for (key, shape) in shapes.properties() {
            self.at(b"shapes", |c| {
                c.at(key.bytes(), |c| {
                    c.shape(shape, schema);
                    let Some(shape) = shape.object() else { return };
                    let id = shape.get(&key::ID).text();
                    if id.is_none_or(|id| id.bytes() != key.bytes()) {
                        c.fault_at(&key::ID, INVALID_VALUE, "key and id differ");
                    }
                });
            });
        }
    }
}

fn is_image_src(src: &Text) -> bool {
    const TYPES: [&[u8]; 4] = [b"png", b"jpeg", b"webp", b"gif"];
    let data = src.bytes().strip_prefix(b"data:image/").and_then(|rest| {
        let data = TYPES.iter().find_map(|kind| rest.strip_prefix(*kind))?;
        data.strip_prefix(b";base64,")
    });
    let Some(data) = data else { return false };
    let data = data.strip_suffix(b"=").unwrap_or(data);
    let data = data.strip_suffix(b"=").unwrap_or(data);
    let is_part = |c: &u8| c.is_ascii_alphanumeric() || matches!(c, b'+' | b'/');
    !data.is_empty() && data.iter().all(is_part)
}

/// Checks a shape. `path` goes before the place of each fault
pub fn check_shape(shape: &Value, path: &[u8]) -> Checked {
    run(path, |c| c.shape(shape, SCHEMA))
}

/// Checks a whole drawing, as it is saved
pub fn check_scene(data: &Value) -> Checked {
    run(b"", |c| match data.object() {
        Some(v) => c.scene(v),
        None => c.fault(INVALID_TYPE, "Scene must be an object"),
    })
}

/// Checks `{ op: "put", shape }`, `{ op: "update", id, props }` or `{ op: "delete", id }`
pub fn check_patch(patch: &Value) -> Checked {
    run(b"", |c| {
        let Some(v) = patch.object() else {
            return c.fault(INVALID_TYPE, "a patch must be an object");
        };
        let op = v.get(&key::OP);
        if op.is("put") {
            c.only(v, &[&[key::OP, key::SHAPE]]);
            c.at(b"shape", |c| c.shape(v.get(&key::SHAPE), SCHEMA));
        } else if op.is("update") {
            c.only(v, &[&[key::OP, key::ID, key::PROPS]]);
            c.at(b"id", |c| c.id(v.get(&key::ID)));
            c.at(b"props", |c| c.props(v.get(&key::PROPS)));
        } else if op.is("delete") {
            c.only(v, &[&[key::OP, key::ID]]);
            c.at(b"id", |c| c.id(v.get(&key::ID)));
        } else {
            c.fault_at(&key::OP, INVALID_VALUE, "op must be put / update / delete");
        }
    })
}
