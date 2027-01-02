//! Values as bytes, in both directions. `packages/path2draw/src/wasm/codec.ts` is the other side.

use alloc::vec::Vec;
use path2draw::scene::value::{Key, NAMES, Object, Text, Value};

const UNDEFINED: u8 = 0;
const NULL: u8 = 1;
const FALSE: u8 = 2;
const TRUE: u8 = 3;
const NUMBER: u8 = 4;
const TEXT: u8 = 5;
const NUMBERS: u8 = 6;
const LIST: u8 = 7;
const OBJECT: u8 = 8;
const OTHER: u8 = 9;
/// The value that the object before had under this name
const SAME: u8 = 10;
/// In place of the number of a name, before a text
const OTHER_NAME: u8 = 255;

/// JavaScript writes only what `read` takes, so an input that ends too early is a bug, which stops
/// the module
pub struct Reader<'a>(pub &'a [u8]);

impl<'a> Reader<'a> {
    fn bytes(&mut self, count: usize) -> &'a [u8] {
        let (bytes, rest) = self.0.split_at(count);
        self.0 = rest;
        bytes
    }

    pub fn byte(&mut self) -> u8 {
        self.bytes(1)[0]
    }

    pub fn count(&mut self) -> usize {
        let bytes = self.bytes(4);
        u32::from_le_bytes([bytes[0], bytes[1], bytes[2], bytes[3]]) as usize
    }

    pub fn numbers(&mut self, count: usize) -> impl Iterator<Item = f64> + use<'a> {
        let (numbers, _) = self.bytes(count * 8).as_chunks::<8>();
        numbers.iter().map(|bytes| f64::from_le_bytes(*bytes))
    }

    pub fn all_numbers(&mut self) -> Vec<f64> {
        let count = self.count();
        self.numbers(count).collect()
    }

    pub fn text(&mut self) -> Text {
        let length = self.count();
        Text::new(self.bytes(length))
    }

    fn name(&mut self) -> Key {
        match self.byte() {
            OTHER_NAME => Key::Other(self.text()),
            at => Key::Known(at),
        }
    }

    pub fn value(&mut self) -> Value {
        match self.byte() {
            UNDEFINED => Value::Undefined,
            NULL => Value::Null,
            FALSE => Value::Bool(false),
            TRUE => Value::Bool(true),
            NUMBER => Value::Number(self.numbers(1).next().unwrap_or(f64::NAN)),
            TEXT => Value::Text(self.text()),
            NUMBERS => {
                let count = self.count();
                Value::Numbers(self.numbers(count).collect())
            }
            LIST => Value::List(self.values().into()),
            OBJECT => Value::Object(self.object()),
            _ => Value::Other,
        }
    }

    pub fn object(&mut self) -> Object {
        let count = self.count();
        Object::new((0..count).map(|_| (self.name(), self.value())).collect())
    }

    pub fn values(&mut self) -> Vec<Value> {
        let count = self.count();
        (0..count).map(|_| self.value()).collect()
    }

    pub fn texts(&mut self) -> Vec<Text> {
        let count = self.count();
        (0..count).map(|_| self.text()).collect()
    }
}

/// Where the bytes go
pub trait Out {
    fn put(&mut self, bytes: &[u8]);
}

impl Out for Vec<u8> {
    fn put(&mut self, bytes: &[u8]) {
        self.extend_from_slice(bytes);
    }
}

pub fn write_count(out: &mut impl Out, count: usize) {
    out.put(&(count as u32).to_le_bytes());
}

pub fn write_number(out: &mut impl Out, n: f64) {
    out.put(&n.to_le_bytes());
}

pub fn write_numbers(out: &mut impl Out, all: &[f64]) {
    write_count(out, all.len());
    all.iter().for_each(|n| write_number(out, *n));
}

pub fn write_text(out: &mut impl Out, text: &[u8]) {
    write_count(out, text.len());
    out.put(text);
}

pub fn write_value(out: &mut impl Out, value: &Value) {
    match value {
        Value::Undefined => out.put(&[UNDEFINED]),
        Value::Null => out.put(&[NULL]),
        Value::Bool(false) => out.put(&[FALSE]),
        Value::Bool(true) => out.put(&[TRUE]),
        Value::Number(n) => {
            out.put(&[NUMBER]);
            write_number(out, *n);
        }
        Value::Text(text) => {
            out.put(&[TEXT]);
            write_text(out, text.bytes());
        }
        Value::Numbers(list) => {
            out.put(&[NUMBERS]);
            write_numbers(out, list);
        }
        Value::List(list) => {
            out.put(&[LIST]);
            write_count(out, list.len());
            list.iter().for_each(|one| write_value(out, one));
        }
        Value::Object(object) => {
            out.put(&[OBJECT]);
            write_object(out, object);
        }
        Value::Other => out.put(&[OTHER]),
    }
}

pub fn write_object(out: &mut impl Out, object: &Object) {
    write_object_after(out, object, &Object::default());
}

/// Leaves out the long values that the object shares with `before`, which JavaScript has
pub fn write_object_after(out: &mut impl Out, object: &Object, before: &Object) {
    write_count(out, object.properties().len());
    for (key, value) in object.properties() {
        match key {
            Key::Known(at) => out.put(&[*at]),
            Key::Other(text) => {
                out.put(&[OTHER_NAME]);
                write_text(out, text.bytes());
            }
        }
        if value.is_shared_with(before.get(key)) {
            out.put(&[SAME]);
        } else {
            write_value(out, value);
        }
    }
}

/// The names of the properties, whose places JavaScript sends instead of them
pub fn write_names(out: &mut Vec<u8>) {
    write_count(out, NAMES.len());
    NAMES
        .iter()
        .for_each(|name| write_text(out, name.as_bytes()));
}
