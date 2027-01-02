//! How the colors and the line of a shape turn into those of another form.

use super::lines::write_numbers;
use crate::geometry::num::write;
use crate::paint::color::{Rgba, rgba_of, round};
use crate::scene::reach::Style;
use crate::scene::value::{Key, Object, Text, Value, key};
use alloc::vec::Vec;

/// The colors that only a browser reads, as it told them, and those it is still to tell
#[derive(Default)]
pub struct Colors {
    known: Vec<(Text, Rgba)>,
    pub missing: Vec<Text>,
}

impl Colors {
    pub fn learn(&mut self, colors: Vec<(Text, Rgba)>) {
        self.known.extend(colors);
        self.missing.clear();
    }

    fn of(&mut self, css: &Text) -> Rgba {
        let known = || self.known.iter().find(|(known, _)| known == css);
        let found = rgba_of(css.bytes()).or_else(|| known().map(|(_, rgba)| *rgba));
        found.unwrap_or_else(|| {
            if !self.missing.contains(css) {
                self.missing.push(css.clone());
            }
            [0.0, 0.0, 0.0, 1.0]
        })
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Look {
    /// The opacity is that of the color and of the shape together
    pub fill: Option<Rgba>,
    pub stroke: Option<Rgba>,
    pub width: f64,
}

impl Look {
    fn of(style: &Object, colors: &mut Colors, recolor: &dyn Fn(&Text) -> Text) -> Self {
        let style = Style(Some(style));
        let alpha = style.number(&key::GLOBAL_ALPHA, 1.0);
        let mut paint = |key| {
            let [red, green, blue, opacity] = colors.of(&recolor(style.get(&key).text()?));
            Some([red, green, blue, opacity * alpha])
        };
        let stroke = paint(key::STROKE_STYLE);
        Look {
            fill: paint(key::FILL_STYLE),
            stroke,
            width: stroke.map_or(0.0, |_| style.number(&key::LINE_WIDTH, 1.0)),
        }
    }

    /// A fill that only the other form has comes into sight, and a line that only it has grows from
    /// no width
    fn with_those_of(self, other: &Look) -> Look {
        let unseen = other
            .fill
            .map(|[red, green, blue, _]| [red, green, blue, 0.0]);
        Look {
            fill: self.fill.or(unseen),
            stroke: self.stroke.or(other.stroke),
            ..self
        }
    }
}

/// The looks of a shape and of the form it turns into: each has the paints of both
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Looks {
    pub from: Look,
    pub to: Look,
}

pub fn write_rgb(out: &mut Vec<u8>, color: &[f64]) {
    for (i, part) in color[..3].iter().enumerate() {
        if i > 0 {
            out.push(b',');
        }
        write(out, round(part * 255.0), 0);
    }
}

impl Looks {
    /// `recolor` changes each color before the two are mixed
    pub fn of(both: [&Object; 2], colors: &mut Colors, recolor: &dyn Fn(&Text) -> Text) -> Self {
        let [from, to] = both.map(|style| Look::of(style, colors, recolor));
        Looks {
            from: from.with_those_of(&to),
            to: to.with_those_of(&from),
        }
    }

    /// The style when it has come this far (0 to 1) to the other form
    pub fn style(&self, style: &Object, share: f64) -> Object {
        let between = |from: f64, to: f64| from + (to - from) * share;
        let mixed = |from: Option<Rgba>, to: Option<Rgba>| {
            let (from, to) = (from?, to?);
            let now: [f64; 4] = core::array::from_fn(|i| between(from[i], to[i]));
            let mut text = b"rgba(".to_vec();
            write_rgb(&mut text, &now);
            text.push(b',');
            write_numbers(&mut text, &now[3..]);
            text.push(b')');
            Some(Value::Text(Text::new(&text)))
        };
        let width = between(self.from.width, self.to.width);
        let fill = mixed(self.from.fill, self.to.fill);
        let stroke = mixed(self.from.stroke, self.to.stroke).filter(|_| width > 0.0);
        let changed = [
            key::FILL_STYLE,
            key::STROKE_STYLE,
            key::LINE_WIDTH,
            key::GLOBAL_ALPHA,
        ];
        let rest = style.properties().iter();
        let mut next: Vec<(Key, Value)> = rest
            .filter(|(own, _)| !changed.contains(own))
            .cloned()
            .collect();
        // It is in the colors
        next.push((key::GLOBAL_ALPHA, Value::Number(1.0)));
        next.extend(fill.map(|fill| (key::FILL_STYLE, fill)));
        if let Some(stroke) = stroke {
            next.push((key::STROKE_STYLE, stroke));
            next.push((key::LINE_WIDTH, Value::Number(width)));
        }
        Object::new(next)
    }
}
