//! The places of a motion at times, as an animation of an SVG has them.

use crate::motion::times::{Curve, LINEAR, Repeat, Times, To, ease, mirrored, piece_of, time_of};
use alloc::vec::Vec;

#[derive(Clone, Debug)]
pub struct Stop {
    /// The part (0 to 1) of the round, or of the cycle
    pub at: f64,
    pub value: Vec<f64>,
    /// How it goes from here to the next stop; at an even pace without one
    pub curve: Option<Curve>,
}

impl Stop {
    pub fn new(at: f64, value: &[f64]) -> Self {
        Stop {
            at,
            value: value.to_vec(),
            curve: None,
        }
    }

    fn moved(&self, at: f64) -> Self {
        Stop { at, ..self.clone() }
    }
}

const MOST_ROUNDS: f64 = 200.0;

/// The same way from its end to its start
pub fn backwards(stops: &[Stop]) -> Vec<Stop> {
    let all = stops.iter().enumerate().rev();
    all.map(|(i, stop)| Stop {
        at: 1.0 - stop.at,
        value: stop.value.clone(),
        curve: i
            .checked_sub(1)
            .and_then(|before| stops[before].curve.as_ref().map(mirrored)),
    })
    .collect()
}

pub fn within(stops: &[Stop], from: f64, to: f64) -> impl Iterator<Item = Stop> {
    stops
        .iter()
        .map(move |stop| stop.moved(from + stop.at * (to - from)))
}

/// The stops of a whole motion at an even pace, at the times when its easing reaches them
fn eased(stops: &[Stop], curve: &Curve) -> Vec<Stop> {
    let times: Vec<f64> = stops.iter().map(|stop| time_of(curve, stop.at)).collect();
    let all = stops.iter().enumerate();
    all.map(|(i, stop)| Stop {
        at: times[i],
        value: stop.value.clone(),
        curve: times
            .get(i + 1)
            .map(|next| piece_of(curve, times[i], *next)),
    })
    .collect()
}

/// One round of a motion, with its easing. `stops` are at an even pace, and are how the shape
/// appears. `is_blink`: each half of the way has the easing
pub fn one_round(stops: &[Stop], times: &Times, is_blink: bool) -> Vec<Stop> {
    let curve = &times.curve;
    if is_blink {
        let with_curve = |stop: &Stop| Stop {
            curve: Some(*curve),
            ..stop.clone()
        };
        return stops.iter().map(with_curve).collect();
    }
    if times.to == To::Out {
        return eased(&backwards(stops), curve);
    }
    let appears = eased(stops, curve);
    if times.to != To::InOut {
        return appears;
    }
    let way = times.duration / times.round();
    let goes = eased(&backwards(stops), curve);
    let goes = within(&goes, 1.0 - way, 1.0).skip(if way < 0.5 { 0 } else { 1 });
    within(&appears, 0.0, way).chain(goes).collect()
}

/// The stops of a motion, from those of one round, for one cycle of the whole drawing, in seconds:
/// its delay, its rounds, and its end until the others have ended. A round that the end of the cycle
/// cuts off stops where it is then, as on the canvas. `None` for a motion of so many rounds that they
/// are not worth writing out: it goes on by itself.
pub fn in_one_cycle(there: &[Stop], times: &Times, cycle: f64) -> Option<Vec<Stop>> {
    const A_JUMP: f64 = 0.000001;
    let duration = times.round();
    let repeats = times.repeat != Repeat::Once;
    if repeats && (cycle - times.delay) / duration > MOST_ROUNDS {
        return None;
    }
    let back = backwards(there);
    // With `at` in seconds
    let mut stops = alloc::vec![Stop::new(0.0, &there[0].value)];
    let mut round = 0_u32;
    while round == 0 || repeats {
        let start = times.delay + round as f64 * duration;
        if start >= cycle {
            break;
        }
        let turns_back = times.repeat == Repeat::Alternate && round % 2 == 1;
        let steps = if turns_back { &back } else { there };
        for (i, step) in steps.iter().enumerate() {
            let seconds = start + step.at * duration;
            let before = i.checked_sub(1).map(|i| &steps[i]);
            let Some(before) = before.filter(|_| seconds > cycle) else {
                stops.push(step.moved(seconds));
                continue;
            };
            let from = start + before.at * duration;
            if from >= cycle {
                break;
            }
            let share = (cycle - from) / (seconds - from);
            let whole = before.curve.unwrap_or(LINEAR);
            let reached = ease(&whole, share);
            stops.pop();
            stops.push(Stop {
                curve: Some(piece_of(&whole, 0.0, share)),
                ..before.moved(from)
            });
            let both = before.value.iter().zip(&step.value);
            let cut: Vec<f64> = both.map(|(v, to)| v + (to - v) * reached).collect();
            stops.push(Stop::new(cycle, &cut));
            break;
        }
        round += 1;
    }
    stops.extend(stops.last().map(|last| Stop::new(cycle, &last.value)));

    let mut last = -1.0;
    let mut in_cycle = Vec::new();
    for (i, stop) in stops.iter().enumerate() {
        let part = (stop.at / cycle).min(1.0);
        // The same place twice: once is enough for the same look, and a jump needs a place of its own
        let next = stops.get(i + 1);
        if next.is_some_and(|next| next.at == stop.at && next.value == stop.value) {
            continue;
        }
        let place = if part <= last { last + A_JUMP } else { part };
        if place > 1.0 {
            break;
        }
        in_cycle.push(stop.moved(place));
        last = place;
    }
    Some(in_cycle)
}
