//! How far a motion is at a time.

use crate::geometry::num::floor;
use crate::scene::value::{Object, Value, key};

/// A `cubic-bezier()` of CSS, and the `keySplines` of one segment of an SVG animation
pub type Curve = [f64; 4];

pub const LINEAR: Curve = [0.0, 0.0, 1.0, 1.0];
const EASE_IN: Curve = [0.42, 0.0, 1.0, 1.0];
const EASE_OUT: Curve = [0.0, 0.0, 0.58, 1.0];
const EASE_IN_OUT: Curve = [0.42, 0.0, 0.58, 1.0];
const STAY_SECONDS: f64 = 1.0;

pub fn is_linear([x1, y1, x2, y2]: &Curve) -> bool {
    x1 == y1 && x2 == y2
}

fn height_at(a: f64, b: f64, t: f64) -> f64 {
    let u = 1.0 - t;
    3.0 * (u * u) * t * a + 3.0 * u * t * t * b + t * t * t
}

/// The `t` at which a coordinate of the curve, which only grows, is `goal`
fn place_of(a: f64, b: f64, goal: f64) -> f64 {
    const HALVINGS: u32 = 45;
    if goal <= 0.0 {
        return 0.0;
    }
    if goal >= 1.0 {
        return 1.0;
    }
    let (mut low, mut high) = (0.0, 1.0);
    for _ in 0..HALVINGS {
        let middle = (low + high) / 2.0;
        if height_at(a, b, middle) < goal {
            low = middle;
        } else {
            high = middle;
        }
    }
    (low + high) / 2.0
}

/// How far (0 to 1) the curve comes in a part (0 to 1) of its time
pub fn ease(curve: &Curve, time: f64) -> f64 {
    let [x1, y1, x2, y2] = *curve;
    if is_linear(curve) {
        return time;
    }
    height_at(y1, y2, place_of(x1, x2, time))
}

/// The time at which the curve has come so far: the opposite of `ease`
pub fn time_of(curve: &Curve, reached: f64) -> f64 {
    let [x1, y1, x2, y2] = *curve;
    if is_linear(curve) {
        return reached;
    }
    height_at(x1, x2, place_of(y1, y2, reached))
}

/// The part of the curve between two times, as a curve of its own
pub fn piece_of(curve: &Curve, from: f64, to: f64) -> Curve {
    if is_linear(curve) || to <= from {
        return LINEAR;
    }
    let [x1, y1, x2, y2] = *curve;
    let (s, t) = (place_of(x1, x2, from), place_of(x1, x2, to));
    let handles = |a: f64, b: f64| {
        let at = |u: f64, v: f64, w: f64| {
            a * (u * (1.0 - v) * (1.0 - w) + v * (1.0 - u) * (1.0 - w) + w * (1.0 - u) * (1.0 - v))
                + b * (u * v * (1.0 - w) + u * w * (1.0 - v) + v * w * (1.0 - u))
                + u * v * w
        };
        let (start, end) = (at(s, s, s), at(t, t, t));
        let share = |value: f64| {
            if end > start {
                ((value - start) / (end - start)).clamp(0.0, 1.0)
            } else {
                0.0
            }
        };
        [share(at(s, s, t)), share(at(s, t, t))]
    };
    let ([from_x, to_x], [from_y, to_y]) = (handles(x1, x2), handles(y1, y2));
    [from_x, from_y, to_x, to_y]
}

/// The curve when its time goes backwards
pub fn mirrored([x1, y1, x2, y2]: &Curve) -> Curve {
    [1.0 - x2, 1.0 - y2, 1.0 - x1, 1.0 - y1]
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Repeat {
    Once,
    Loop,
    Alternate,
}

/// Whether what moves is there at the end, at the start, or in between
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum To {
    In,
    Out,
    InOut,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Times {
    pub delay: f64,
    /// Of one way
    pub duration: f64,
    pub stay: f64,
    pub repeat: Repeat,
    pub curve: Curve,
    pub to: To,
}

impl Times {
    /// `to` and `curve`: those of a motion that has none
    pub fn of(motion: &Object, to: To, curve: Curve) -> Self {
        let number = |key, without: f64| motion.get(&key).number().unwrap_or(without);
        let is = |key, text| motion.get(&key).is(text);
        Times {
            delay: number(key::DELAY, 0.0),
            duration: number(key::DURATION, 1.0),
            stay: number(key::STAY, STAY_SECONDS),
            repeat: if is(key::REPEAT, "loop") {
                Repeat::Loop
            } else if is(key::REPEAT, "alternate") {
                Repeat::Alternate
            } else {
                Repeat::Once
            },
            curve: match motion.get(&key::EASING) {
                Value::Undefined => curve,
                easing if easing.is("ease-in") => EASE_IN,
                easing if easing.is("ease-out") => EASE_OUT,
                easing if easing.is("linear") => LINEAR,
                _ => EASE_IN_OUT,
            },
            to: if is(key::TO, "in") {
                To::In
            } else if is(key::TO, "out") {
                To::Out
            } else if is(key::TO, "in-out") {
                To::InOut
            } else {
                to
            },
        }
    }

    /// Of a motion that says nothing of its `to`, and of a filter
    pub fn eased(motion: &Object, to: To) -> Self {
        Times::of(motion, to, EASE_IN_OUT)
    }

    /// The seconds from the start to the end, once
    pub fn round(&self) -> f64 {
        match self.to {
            To::InOut => 2.0 * self.duration + self.stay,
            _ => self.duration,
        }
    }

    /// The seconds after which it looks as at its start again
    pub fn there_and_back(&self) -> f64 {
        let ways = if self.repeat == Repeat::Alternate {
            2.0
        } else {
            1.0
        };
        self.round() * ways
    }

    /// The same, with its delay
    pub fn whole_round(&self) -> f64 {
        self.delay + self.there_and_back()
    }

    /// The part (0 to 1) of its round that it is in, in time
    pub fn progress(&self, seconds: f64) -> f64 {
        let rounds = (seconds - self.delay).max(0.0) / self.round();
        match self.repeat {
            Repeat::Once => rounds.min(1.0),
            Repeat::Loop => rounds % 1.0,
            Repeat::Alternate => 1.0 - (1.0 - rounds % 2.0).abs(),
        }
    }

    pub fn eased_progress(&self, seconds: f64) -> f64 {
        ease(&self.curve, self.progress(seconds))
    }

    /// How much (0 to 1) there is of a shape that appears or disappears
    pub fn presence(&self, seconds: f64) -> f64 {
        let progress = self.progress(seconds);
        match self.to {
            To::In => ease(&self.curve, progress),
            To::Out => 1.0 - ease(&self.curve, progress),
            To::InOut => {
                let way = self.duration / self.round();
                if progress < way {
                    ease(&self.curve, progress / way)
                } else {
                    1.0 - ease(&self.curve, (progress - 1.0 + way).max(0.0) / way)
                }
            }
        }
    }
}

/// From when the clock of a filter runs, and how much there is of the filter
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Moment {
    /// Above 0, up to 1
    pub strength: f64,
    /// The frames since its clock started, and after how many it starts again. No clock where it
    /// stands still
    pub clock: Option<[f64; 2]>,
}

pub const FRAMES_IN_A_SECOND: f64 = 12.0;
/// A time that is meant to be the start of a frame can be a little before it
pub const A_LITTLE: f64 = 1e-6;

/// How a filter is at a time, `None` when it does nothing. `has_to`: it comes or goes. With `cycle`,
/// the seconds of the whole drawing, everything starts again at its end
pub fn moment_at(times: &Times, has_to: bool, seconds: f64, cycle: f64) -> Option<Moment> {
    let time = if cycle == 0.0 {
        seconds
    } else {
        seconds % cycle
    } + A_LITTLE;
    let delay = times.delay;
    let round = times.there_and_back();
    let repeats = times.repeat != Repeat::Once;
    if !has_to && time < delay {
        return None;
    }
    let is_over = !repeats && time >= delay + round;
    if is_over && (!has_to || times.to == To::In) {
        return None;
    }
    if is_over && cycle == 0.0 {
        return Some(Moment {
            strength: 1.0,
            clock: None,
        });
    }
    let (start, lasts) = match (has_to, repeats) {
        _ if is_over => (delay + round, f64::INFINITY),
        (false, true) => (delay, f64::INFINITY),
        (false, false) => (delay, round),
        (true, false) => (0.0, delay + round),
        (true, true) if time < delay => (0.0, delay),
        (true, true) => (delay + floor((time - delay) / round) * round, round),
    };
    let frame = floor((time - start) * FRAMES_IN_A_SECOND);
    let at = start + frame / FRAMES_IN_A_SECOND + A_LITTLE;
    let strength = if has_to {
        1.0 - times.presence(at)
    } else {
        1.0
    };
    let lasts = if cycle == 0.0 {
        lasts
    } else {
        lasts.min(cycle - start)
    };
    (strength > 0.0).then_some(Moment {
        strength,
        clock: Some([frame, lasts * FRAMES_IN_A_SECOND]),
    })
}
