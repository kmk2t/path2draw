//! What is in an SVG, as a tree: who writes it as text has to leave out the characters that XML
//! cannot hold, and to write `<`, `&` and the like as XML has them.

use crate::geometry::num;
use alloc::boxed::Box;
use alloc::vec::Vec;
use core::ops::{Deref, DerefMut};

/// As small as an address, as it is handed on and on while it is made
#[derive(Clone, Debug, PartialEq)]
pub struct Element(Box<Node>);

#[derive(Clone, Debug, PartialEq)]
pub struct Node {
    pub name: &'static str,
    /// In the order they are written
    pub attributes: Vec<(&'static str, Vec<u8>)>,
    pub content: Content,
}

#[derive(Clone, Debug, PartialEq)]
pub enum Content {
    Text(Vec<u8>),
    Elements(Vec<Element>),
}

impl Deref for Element {
    type Target = Node;

    fn deref(&self) -> &Node {
        &self.0
    }
}

impl DerefMut for Element {
    fn deref_mut(&mut self) -> &mut Node {
        &mut self.0
    }
}

impl Element {
    pub fn new(name: &'static str) -> Self {
        Element(Box::new(Node {
            name,
            attributes: Vec::new(),
            content: Content::Elements(Vec::new()),
        }))
    }

    pub fn with(mut self, name: &'static str, value: Vec<u8>) -> Self {
        self.attributes.push((name, value));
        self
    }

    pub fn with_word(self, name: &'static str, word: &str) -> Self {
        self.with(name, word.as_bytes().to_vec())
    }

    pub fn with_some(self, name: &'static str, value: Option<Vec<u8>>) -> Self {
        match value {
            Some(value) => self.with(name, value),
            None => self,
        }
    }

    pub fn holding(mut self, content: Vec<Element>) -> Self {
        self.content = Content::Elements(content);
        self
    }

    pub fn saying(mut self, text: Vec<u8>) -> Self {
        self.content = Content::Text(text);
        self
    }

    pub fn push(&mut self, one: Element) {
        if let Content::Elements(all) = &mut self.content {
            all.push(one);
        }
    }

    /// In the place of the attribute when it is there
    pub fn set(&mut self, name: &'static str, value: Vec<u8>) {
        match self.attributes.iter_mut().find(|(own, _)| *own == name) {
            Some((_, own)) => *own = value,
            None => self.attributes.push((name, value)),
        }
    }

    pub fn remove(&mut self, name: &str) {
        self.attributes.retain(|(own, _)| *own != name);
    }

    pub fn add_class(&mut self, class: &str) {
        let class = class.as_bytes();
        match self.attributes.iter_mut().find(|(own, _)| *own == "class") {
            Some((_, own)) => {
                own.push(b' ');
                own.extend_from_slice(class);
            }
            None => self.attributes.push(("class", class.to_vec())),
        }
    }
}

pub fn number(x: f64, precision: u32) -> Vec<u8> {
    let mut text = Vec::new();
    num::write(&mut text, x, precision);
    text
}

pub fn numbers(all: &[f64], precision: u32, between: u8) -> Vec<u8> {
    let mut text = Vec::new();
    for (i, x) in all.iter().enumerate() {
        if i > 0 {
            text.push(between);
        }
        num::write(&mut text, *x, precision);
    }
    text
}

/// `CSS.escape` of a browser
pub fn escape(name: &[u8]) -> Vec<u8> {
    let mut text = Vec::with_capacity(name.len());
    for (i, byte) in name.iter().enumerate() {
        let is_early = i == 0 || i == 1 && name[0] == b'-';
        match byte {
            0 => text.extend_from_slice("\u{fffd}".as_bytes()),
            b'0'..=b'9' if !is_early => text.push(*byte),
            1..=0x1f | 0x7f | b'0'..=b'9' => {
                text.push(b'\\');
                if *byte > 0xf {
                    text.push(b'0' + (byte >> 4));
                }
                text.push(b"0123456789abcdef"[*byte as usize & 0xf]);
                text.push(b' ');
            }
            b'-' if name.len() > 1 => text.push(*byte),
            b'_' | b'a'..=b'z' | b'A'..=b'Z' | 0x80.. => text.push(*byte),
            _ => text.extend([b'\\', *byte]),
        }
    }
    text
}

/// The value of an attribute that refers to the element with this id
pub fn link_to(id: &[u8]) -> Vec<u8> {
    [&b"url(#"[..], &escape(id), b")"].concat()
}
