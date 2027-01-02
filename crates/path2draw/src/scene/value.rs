//! Values as they come in, before and after the check: what JSON has, and what JavaScript has
//! besides. A shape stays in this form, so that it goes out as it came in.

use alloc::sync::Arc;
use alloc::vec::Vec;
use core::fmt;

/// Text as UTF-8, but for the halves of a surrogate pair that stand alone: JavaScript has them, and
/// they are kept as the three bytes that UTF-8 would give them.
#[derive(Clone, PartialEq, Eq, PartialOrd, Ord)]
pub struct Text(Arc<[u8]>);

impl Text {
    pub fn new(bytes: &[u8]) -> Self {
        Text(bytes.into())
    }

    pub fn bytes(&self) -> &[u8] {
        &self.0
    }

    fn is_shared_with(&self, other: &Text) -> bool {
        Arc::ptr_eq(&self.0, &other.0)
    }

    /// The length that JavaScript gives
    pub fn utf16_length(&self) -> usize {
        let units = |byte: &u8| match byte {
            0x80..0xC0 => 0,
            0xF0.. => 2,
            _ => 1,
        };
        self.0.iter().map(units).sum()
    }
}

impl From<&str> for Text {
    fn from(text: &str) -> Self {
        Text::new(text.as_bytes())
    }
}

impl fmt::Debug for Text {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        alloc::string::String::from_utf8_lossy(&self.0).fmt(f)
    }
}

#[derive(Clone, Debug, PartialEq)]
pub enum Key {
    /// An index in `NAMES`
    Known(u8),
    /// Any other, such as the id of a group
    Other(Text),
}

impl Key {
    pub fn bytes(&self) -> &[u8] {
        match self {
            Key::Known(at) => NAMES[*at as usize].as_bytes(),
            Key::Other(text) => text.bytes(),
        }
    }

    pub fn new(name: &[u8]) -> Self {
        let at = NAMES.iter().position(|known| known.as_bytes() == name);
        at.map_or_else(|| Key::Other(Text::new(name)), |at| Key::Known(at as u8))
    }
}

macro_rules! names {
    ($($constant:ident $name:literal)*) => {
        #[allow(non_camel_case_types, clippy::upper_case_acronyms)]
        #[repr(u8)]
        enum At { $($constant),* }

        /// The names of the properties of a drawing. Their places are in what JavaScript sends
        pub const NAMES: &[&str] = &[$($name),*];

        pub mod key {
            use super::{At, Key};
            $(pub const $constant: Key = Key::Known(At::$constant as u8);)*
        }
    };
}

names! {
    ID "id" Z "z" TYPE "type" STYLE "style" D "d" TRANSFORM "transform" HIDDEN "hidden"
    LOCKED "locked" POINTS "points" PRESSURES "pressures" TEXT "text" IMAGE "image"
    GROUPS "groups" MOTION "motion" GROUP_MOTIONS "groupMotions" FILTER "filter"
    GROUP_FILTERS "groupFilters"
    FILL_STYLE "fillStyle" FILL_RULE "fillRule" STROKE_STYLE "strokeStyle" LINE_WIDTH "lineWidth"
    LINE_CAP "lineCap" LINE_JOIN "lineJoin" MITER_LIMIT "miterLimit" LINE_DASH "lineDash"
    LINE_DASH_OFFSET "lineDashOffset" GLOBAL_ALPHA "globalAlpha" SHADOW_COLOR "shadowColor"
    SHADOW_BLUR "shadowBlur" SHADOW_OFFSET_X "shadowOffsetX" SHADOW_OFFSET_Y "shadowOffsetY"
    BLUR "blur"
    VALUE "value" SIZE "size" FAMILY "family"
    SRC "src" WIDTH "width" HEIGHT "height" GRAYSCALE "grayscale" SEPIA "sepia"
    BRIGHTNESS "brightness" CONTRAST "contrast"
    AMOUNT "amount" TO "to" STAY "stay" DURATION "duration" DELAY "delay" REPEAT "repeat"
    EASING "easing" X "x" Y "y" TURNS "turns" SCALE "scale" ORDER "order"
    SCHEMA "schema" BACKGROUND "background" SHAPES "shapes" INFINITE "infinite"
    OP "op" SHAPE "shape" PROPS "props"
}

/// A copy of a value shares what is in it
#[derive(Clone, Debug, PartialEq)]
pub enum Value {
    Undefined,
    Null,
    Bool(bool),
    Number(f64),
    Text(Text),
    /// A list of nothing but numbers, which may be empty
    Numbers(Arc<[f64]>),
    List(Arc<[Value]>),
    Object(Object),
    /// What only JavaScript has: a function, an instance of a class
    Other,
}

static UNDEFINED: &Value = &Value::Undefined;

impl Value {
    /// Whether both are the same text, list or object in the memory, and so equal
    pub fn is_shared_with(&self, other: &Value) -> bool {
        match (self, other) {
            (Value::Text(a), Value::Text(b)) => a.is_shared_with(b),
            (Value::Numbers(a), Value::Numbers(b)) => Arc::ptr_eq(a, b),
            (Value::List(a), Value::List(b)) => Arc::ptr_eq(a, b),
            (Value::Object(a), Value::Object(b)) => a.is_shared_with(b),
            _ => false,
        }
    }

    pub fn object(&self) -> Option<&Object> {
        match self {
            Value::Object(object) => Some(object),
            _ => None,
        }
    }

    pub fn number(&self) -> Option<f64> {
        match self {
            Value::Number(n) => Some(*n),
            _ => None,
        }
    }

    pub fn numbers(&self) -> Option<&[f64]> {
        match self {
            Value::Numbers(list) => Some(list),
            _ => None,
        }
    }

    pub fn text(&self) -> Option<&Text> {
        match self {
            Value::Text(text) => Some(text),
            _ => None,
        }
    }

    pub fn is(&self, text: &str) -> bool {
        self.text()
            .is_some_and(|own| own.bytes() == text.as_bytes())
    }

    pub fn is_undefined(&self) -> bool {
        matches!(self, Value::Undefined)
    }

    /// The items of a list. Those of `Numbers` are made here
    pub fn items(&self) -> Option<Arc<[Value]>> {
        match self {
            Value::List(list) => Some(list.clone()),
            Value::Numbers(list) => Some(list.iter().map(|n| Value::Number(*n)).collect()),
            _ => None,
        }
    }
}

/// The properties of an object in their order. Each name is there once
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Object(Arc<[(Key, Value)]>);

impl Object {
    pub fn new(properties: Vec<(Key, Value)>) -> Self {
        Object(properties.into())
    }

    pub fn is_shared_with(&self, other: &Object) -> bool {
        Arc::ptr_eq(&self.0, &other.0)
    }

    /// Whether both have the same properties, in any order. Quick where they share their values
    pub fn is_alike(&self, other: &Object) -> bool {
        let is_there = |(key, own): &(Key, Value)| {
            let other = other.get(key);
            own.is_shared_with(other) || own == other
        };
        self.0.len() == other.0.len() && self.0.iter().all(is_there)
    }

    pub fn properties(&self) -> &[(Key, Value)] {
        &self.0
    }

    /// `undefined` when there is no such property
    pub fn get(&self, key: &Key) -> &Value {
        let found = match key {
            Key::Known(at) => {
                let is_it = |own: &Key| matches!(own, Key::Known(own) if own == at);
                self.0.iter().find(|(own, _)| is_it(own))
            }
            Key::Other(_) => self.0.iter().find(|(own, _)| own == key),
        };
        found.map_or(UNDEFINED, |(_, value)| value)
    }

    pub fn set(&mut self, key: Key, value: Value) {
        *self = self.with(&key, value);
    }

    /// A copy with this value of the property
    pub fn with(&self, key: &Key, value: Value) -> Self {
        let own = &self.0;
        let place = own.iter().position(|(own, _)| own == key);
        let place = place.unwrap_or(own.len());
        let property = |at: usize| {
            if at == place {
                (key.clone(), value.clone())
            } else {
                own[at].clone()
            }
        };
        (0..own.len().max(place + 1)).map(property).collect()
    }

    pub fn remove(&mut self, key: &Key) {
        let kept = self.0.iter().filter(|(own, _)| own != key);
        *self = Object::new(kept.cloned().collect());
    }
}

impl FromIterator<(Key, Value)> for Object {
    fn from_iter<T: IntoIterator<Item = (Key, Value)>>(properties: T) -> Self {
        Object(properties.into_iter().collect())
    }
}
