//! Values as JSON, for an app that has no JavaScript: what `JSON.parse` and `JSON.stringify` do.

use super::value::{Key, Object, Text, Value};
use crate::geometry::num;
use alloc::collections::BTreeMap;
use alloc::string::String;
use alloc::vec::Vec;

/// No drawing has as many lists and objects in each other, and the stack has an end
const DEEPEST: usize = 64;

struct Reader<'a> {
    text: &'a [u8],
    at: usize,
    depth: usize,
}

/// The place of the byte where it is no JSON any more, or is too deep
pub fn read(text: &str) -> Result<Value, usize> {
    let mut from = Reader {
        text: text.as_bytes(),
        at: 0,
        depth: 0,
    };
    let value = from.value().filter(|_| from.at == text.len());
    value.ok_or(from.at)
}

impl Reader<'_> {
    fn next(&self) -> Option<u8> {
        self.text.get(self.at).copied()
    }

    /// Passes the text if it comes next
    fn take(&mut self, text: &[u8]) -> Option<()> {
        let is_next = self.text[self.at..].starts_with(text);
        is_next.then(|| self.at += text.len())
    }

    fn pass_space(&mut self) {
        while let Some(b' ' | b'\n' | b'\r' | b'\t') = self.next() {
            self.at += 1;
        }
    }

    /// With the space around it
    fn value(&mut self) -> Option<Value> {
        self.pass_space();
        let value = match self.next()? {
            b'n' => self.take(b"null").map(|()| Value::Null),
            b't' => self.take(b"true").map(|()| Value::Bool(true)),
            b'f' => self.take(b"false").map(|()| Value::Bool(false)),
            b'"' => self.text().map(|text| Value::Text(Text::new(&text))),
            b'[' => self.list(),
            b'{' => self.object(),
            _ => self.number().map(Value::Number),
        }?;
        self.pass_space();
        Some(value)
    }

    fn digits(&mut self) -> Option<()> {
        let start = self.at;
        while self.next().is_some_and(|c| c.is_ascii_digit()) {
            self.at += 1;
        }
        (self.at > start).then_some(())
    }

    fn number(&mut self) -> Option<f64> {
        let start = self.at;
        let _ = self.take(b"-");
        if self.take(b"0").is_none() {
            self.digits()?;
        }
        if self.take(b".").is_some() {
            self.digits()?;
        }
        if let Some(b'e' | b'E') = self.next() {
            self.at += 1;
            if let Some(b'+' | b'-') = self.next() {
                self.at += 1;
            }
            self.digits()?;
        }
        let text = core::str::from_utf8(&self.text[start..self.at]).ok()?;
        text.parse().ok()
    }

    /// Four hexadecimal digits
    fn code_unit(&mut self) -> Option<u32> {
        let digits = self.text.get(self.at..self.at + 4)?;
        let mut unit = 0;
        for digit in digits {
            unit = unit * 16 + (*digit as char).to_digit(16)?;
        }
        self.at += 4;
        Some(unit)
    }

    fn text(&mut self) -> Option<Vec<u8>> {
        self.take(b"\"")?;
        let mut out = Vec::new();
        loop {
            let c = self.next().filter(|c| *c >= 0x20)?;
            self.at += 1;
            match c {
                b'"' => return Some(out),
                b'\\' => {
                    let escaped = self.next()?;
                    let at = b"\"\\/bfnrt".iter().position(|c| *c == escaped);
                    if let Some(at) = at {
                        self.at += 1;
                        out.push(b"\"\\/\x08\x0c\n\r\t"[at]);
                    } else {
                        self.take(b"u")?;
                        let unit = self.code_unit()?;
                        self.write_unit(unit, &mut out)?;
                    }
                }
                _ => out.push(c),
            }
        }
    }

    /// With the second half of a surrogate pair, if it comes next. A half alone stays one
    fn write_unit(&mut self, unit: u32, out: &mut Vec<u8>) -> Option<()> {
        let mut code = unit;
        let behind = self.at;
        if (0xD800..0xDC00).contains(&unit) && self.take(b"\\u").is_some() {
            let second = self.code_unit()?;
            if (0xDC00..0xE000).contains(&second) {
                code = 0x10000 + ((unit - 0xD800) << 10) + (second - 0xDC00);
            } else {
                self.at = behind;
            }
        }
        match char::from_u32(code) {
            Some(c) => out.extend_from_slice(c.encode_utf8(&mut [0; 4]).as_bytes()),
            None => out.extend([12, 6, 0].map(|by| {
                let part = (code >> by) as u8;
                if by == 12 {
                    0xE0 | part
                } else {
                    0x80 | part & 0x3F
                }
            })),
        }
        Some(())
    }

    /// What is between two brackets, with commas
    fn items(&mut self, end: &[u8], mut item: impl FnMut(&mut Self) -> Option<()>) -> Option<()> {
        self.at += 1;
        self.depth += 1;
        if self.depth > DEEPEST {
            return None;
        }
        self.pass_space();
        if self.take(end).is_none() {
            loop {
                item(self)?;
                if self.take(b",").is_none() {
                    break;
                }
            }
            self.take(end)?;
        }
        self.depth -= 1;
        Some(())
    }

    fn list(&mut self) -> Option<Value> {
        let mut items = Vec::new();
        self.items(b"]", |from| {
            items.push(from.value()?);
            Some(())
        })?;
        let numbers: Option<Vec<f64>> = items.iter().map(Value::number).collect();
        Some(match numbers {
            Some(numbers) => Value::Numbers(numbers.into()),
            None => Value::List(items.into()),
        })
    }

    fn object(&mut self) -> Option<Value> {
        let mut properties: Vec<(Key, Value)> = Vec::new();
        let mut places = BTreeMap::new();
        self.items(b"}", |from| {
            from.pass_space();
            let name = from.text()?;
            from.pass_space();
            from.take(b":")?;
            let value = from.value()?;
            let key = Key::new(&name);
            // Of two with one name, the last one counts
            let place = *places.entry(name).or_insert(properties.len());
            match properties.get_mut(place) {
                Some((_, before)) => *before = value,
                None => properties.push((key, value)),
            }
            Some(())
        })?;
        Some(Value::Object(Object::new(properties)))
    }
}

pub fn write(value: &Value) -> String {
    let mut out = Vec::new();
    write_value(&mut out, value);
    // Halves of a surrogate pair are escaped, so that it is UTF-8
    String::from_utf8(out).unwrap_or_default()
}

fn write_value(out: &mut Vec<u8>, value: &Value) {
    match value {
        Value::Undefined | Value::Null | Value::Other => out.extend_from_slice(b"null"),
        Value::Bool(true) => out.extend_from_slice(b"true"),
        Value::Bool(false) => out.extend_from_slice(b"false"),
        Value::Number(n) => write_number(out, *n),
        Value::Text(text) => write_text(out, text.bytes()),
        Value::Numbers(list) => {
            write_items(out, b"[]", list.iter(), |out, n| write_number(out, *n));
        }
        Value::List(list) => write_items(out, b"[]", list.iter(), write_value),
        Value::Object(object) => {
            let properties = object.properties().iter();
            let is_there =
                |(_, value): &&(Key, Value)| !matches!(value, Value::Undefined | Value::Other);
            write_items(
                out,
                b"{}",
                properties.filter(is_there),
                |out, (key, value)| {
                    write_text(out, key.bytes());
                    out.push(b':');
                    write_value(out, value);
                },
            );
        }
    }
}

fn write_items<T>(
    out: &mut Vec<u8>,
    brackets: &[u8; 2],
    items: impl Iterator<Item = T>,
    write: impl Fn(&mut Vec<u8>, T),
) {
    out.push(brackets[0]);
    for (i, item) in items.enumerate() {
        if i > 0 {
            out.push(b',');
        }
        write(out, item);
    }
    out.push(brackets[1]);
}

fn write_number(out: &mut Vec<u8>, n: f64) {
    if n.is_finite() {
        num::write_all(out, n);
    } else {
        out.extend_from_slice(b"null");
    }
}

fn write_text(out: &mut Vec<u8>, text: &[u8]) {
    let hex = |n: u32| b"0123456789abcdef"[n as usize & 15];
    let write_unit = |out: &mut Vec<u8>, unit: u32| {
        out.extend_from_slice(b"\\u");
        out.extend([12, 8, 4, 0].map(|by| hex(unit >> by)));
    };
    out.push(b'"');
    let mut rest = text;
    while let Some((&c, after)) = rest.split_first() {
        rest = after;
        match c {
            b'"' | b'\\' => out.extend([b'\\', c]),
            0..0x20 => match b"\x08\x0c\n\r\t".iter().position(|own| *own == c) {
                Some(at) => out.extend([b'\\', b"bfnrt"[at]]),
                None => write_unit(out, c as u32),
            },
            0xED if rest.first().is_some_and(|next| *next >= 0xA0) => {
                let [second, third] = [0, 1].map(|at| rest[at] as u32 & 0x3F);
                write_unit(out, 0xD000 | second << 6 | third);
                rest = &rest[2..];
            }
            _ => out.push(c),
        }
    }
    out.push(b'"');
}
