//! The elements that animate the element they are in.

use super::cycle::{Stop, backwards, in_one_cycle, one_round, within};
use super::element::{Element, number, numbers};
use crate::motion::look::write_rgb;
use crate::motion::morph::write_form;
use crate::motion::times::{LINEAR, Repeat, Times};
use alloc::vec::Vec;

/// The text of an attribute for the numbers of a stop
pub enum Write<'a> {
    Numbers,
    Rgb,
    Form(&'a [(usize, bool)]),
}

impl Write<'_> {
    pub fn text(&self, value: &[f64]) -> Vec<u8> {
        match self {
            Write::Numbers => numbers(value, 6, b' '),
            Write::Rgb => {
                let mut text = b"rgb(".to_vec();
                write_rgb(&mut text, value);
                text.push(b')');
                text
            }
            Write::Form(lines) => {
                let mut text = Vec::new();
                write_form(&mut text, value, lines);
                text
            }
        }
    }
}

/// What a motion changes: an attribute, or one part of the `transform`. Its stops are at an even
/// pace, and of a motion that has a `to`, they are how the shape appears
pub struct Change<'a> {
    pub attribute: &'static str,
    /// The part of the transform, and whether it goes on from that of the animation before it
    pub transform: Option<(&'static str, bool)>,
    pub stops: Vec<Stop>,
    pub write: Write<'a>,
}

impl<'a> Change<'a> {
    pub fn of(attribute: &'static str, stops: Vec<Stop>, write: Write<'a>) -> Self {
        Change {
            attribute,
            transform: None,
            stops,
            write,
        }
    }

    pub fn turn(kind: &'static str, adds: bool, from: &[f64], to: &[f64]) -> Self {
        Change {
            transform: Some((kind, adds)),
            ..Change::of("transform", from_to(from, to), Write::Numbers)
        }
    }
}

pub fn from_to(from: &[f64], to: &[f64]) -> Vec<Stop> {
    Vec::from([Stop::new(0.0, from), Stop::new(1.0, to)])
}

fn there_and_back(stops: &[Stop]) -> Vec<Stop> {
    let there = within(&stops[..stops.len() - 1], 0.0, 0.5);
    there.chain(within(&backwards(stops), 0.5, 1.0)).collect()
}

fn joined(texts: impl Iterator<Item = Vec<u8>>) -> Vec<u8> {
    let texts: Vec<Vec<u8>> = texts.collect();
    texts.join(&b';')
}

pub fn seconds(value: f64) -> Vec<u8> {
    let mut text = number(value, 6);
    text.push(b's');
    text
}

/// With `cycle`, the seconds of the whole drawing, everything starts again at its end
pub fn animations_of(change: &Change, times: &Times, is_blink: bool, cycle: f64) -> Vec<Element> {
    let round = one_round(&change.stops, times, is_blink);
    let again = (cycle != 0.0).then(|| in_one_cycle(&round, times, cycle));
    let again = again.flatten();
    let is_again = again.is_some();
    let turns_back = !is_again && times.repeat == Repeat::Alternate;
    let stops = again.unwrap_or_else(|| {
        if turns_back {
            there_and_back(&round)
        } else {
            round
        }
    });
    let is_endless = is_again || times.repeat != Repeat::Once;
    let even = numbers(&LINEAR, 6, b' ');
    let between = stops[..stops.len() - 1].iter();
    let splines: Vec<Vec<u8>> = between
        .map(|stop| numbers(&stop.curve.unwrap_or(LINEAR), 6, b' '))
        .collect();
    let is_eased = splines.iter().any(|spline| *spline != even);
    let has_delay = !is_again && times.delay != 0.0;
    let text_of = |stop: &Stop| change.write.text(&stop.value);
    let animation = match change.transform {
        Some((kind, adds)) => Element::new("animateTransform")
            .with_word("attributeName", change.attribute)
            .with_word("type", kind)
            .with_some("additive", adds.then(|| b"sum".to_vec())),
        None => Element::new("animate").with_word("attributeName", change.attribute),
    };
    let word = |is_there: bool, word: &str| is_there.then(|| word.as_bytes().to_vec());
    let lasts = if is_again {
        cycle
    } else {
        times.round() * if turns_back { 2.0 } else { 1.0 }
    };
    let animation = animation
        .with("values", joined(stops.iter().map(text_of)))
        .with(
            "keyTimes",
            joined(stops.iter().map(|stop| number(stop.at, 8))),
        )
        .with_some("calcMode", word(is_eased, "spline"))
        .with_some("keySplines", is_eased.then(|| splines.join(&b';')))
        .with_some("begin", has_delay.then(|| seconds(times.delay)))
        .with("dur", seconds(lasts))
        .with_some("repeatCount", word(is_endless, "indefinite"))
        .with_some("fill", word(!is_endless, "freeze"));
    let at_rest = change.stops.last().map(|stop| &stop.value);
    let first = stops.first().filter(|first| {
        has_delay && change.transform.is_none() && at_rest.is_none_or(|rest| first.value != *rest)
    });
    // How it looks during the delay: the animation, which begins later, goes before it
    let waiting = first.map(|first| {
        Element::new("set")
            .with_word("attributeName", change.attribute)
            .with("to", text_of(first))
    });
    waiting.into_iter().chain([animation]).collect()
}
