//! A drag that gives shapes another transform: it moves, resizes or turns them.

use super::frame::{Frame, ROTATE};
use super::groups::{Groups, path_of};
use super::patch::update;
use super::select::selected_in;
use crate::geometry::fit::{Point, point};
use crate::geometry::num::{PI, atan2, cos, floor, sin};
use crate::paint::Painter;
use crate::scene::history::{Moved, Store};
use crate::scene::reach::{matrix_of, multiply};
use crate::scene::table::Shape;
use crate::scene::value::{Object, Text, Value, key};
use alloc::sync::Arc;
use alloc::vec::Vec;

type Matrix = [f64; 6];

const SNAPS_BY: f64 = PI / 12.0;

enum Way {
    Move,
    Resize {
        /// From the corner that stays to the one that is dragged
        side: Point,
        stays: Point,
        /// From the corner to where the press was
        off: Point,
        smallest: f64,
    },
    Pinch {
        around: Point,
        smallest: f64,
    },
    Turn {
        around: Point,
        handle_angle: f64,
        /// The frame around several shapes, which turns with them
        frame: Option<Frame>,
        turned: Option<Frame>,
    },
}

/// What happens to each transform
enum Change {
    By(Point),
    Scale(f64, Point),
    Turn(Matrix),
}

pub struct Drag {
    first: Point,
    way: Way,
    /// As they were pressed, with their numbers: those that are selected, then those that go along
    shapes: Vec<(u32, Arc<Shape>)>,
    selected: usize,
}

fn angle(from: Point, to: Point) -> f64 {
    atan2(to.y - from.y, to.x - from.x)
}

impl Change {
    fn of(&self, before: &Matrix, first: Point) -> Matrix {
        let [a, b, c, d, e, f] = *before;
        match self {
            Change::By(to) => [a, b, c, d, e + to.x - first.x, f + to.y - first.y],
            Change::Scale(by, around) => [
                a * by,
                b * by,
                c * by,
                d * by,
                around.x + (e - around.x) * by,
                around.y + (f - around.y) * by,
            ],
            Change::Turn(turn) => multiply(turn, before),
        }
    }
}

impl Drag {
    fn new(painter: &Painter, ids: &[Text], first: Point, way: Way) -> Self {
        let items = painter.ordered().items();
        let mut places = selected_in(items, ids);
        let selected = places.len();
        places.extend(Groups::new(items).going_along(&places));
        let shapes = places.iter().map(|at| &items[*at]);
        let shapes = shapes
            .map(|item| (item.number, item.shape.clone()))
            .collect();
        Drag {
            first,
            way,
            shapes,
            selected,
        }
    }

    pub fn moving(painter: &Painter, ids: &[Text], first: Point) -> Self {
        Drag::new(painter, ids, first, Way::Move)
    }

    /// The press is on a handle of the frame. `None` when the frame has no size
    pub fn by_handle(
        painter: &Painter,
        ids: &[Text],
        first: Point,
        handle: u32,
        units_per_css_px: f64,
    ) -> Option<Self> {
        let items = painter.ordered().items();
        let places = selected_in(items, ids);
        let frame = Frame::around(items, &places, units_per_css_px)?;
        let way = if handle == ROTATE {
            let around = frame.middle();
            Way::Turn {
                around,
                handle_angle: angle(around, frame.rotate_handle(1.0)),
                frame: (places.len() > 1).then_some(frame),
                turned: None,
            }
        } else {
            let corners = frame.corners(0.0);
            let corner = corners[handle as usize % 4];
            let stays = corners[(handle as usize + 2) % 4];
            let side = corner - stays;
            if side.dot(side) == 0.0 {
                return None;
            }
            Way::Resize {
                side,
                stays,
                off: first - corner,
                smallest: frame.smallest_factor(units_per_css_px),
            }
        };
        Some(Drag::new(painter, ids, first, way))
    }

    /// Two fingers, which are both in the frame, or `None`
    pub fn by_pinch(
        painter: &Painter,
        ids: &[Text],
        fingers: [Point; 2],
        units_per_css_px: f64,
    ) -> Option<Self> {
        let items = painter.ordered().items();
        let frame = Frame::around(items, &selected_in(items, ids), units_per_css_px)?;
        let [one, two] = fingers;
        let way = Way::Pinch {
            around: point((one.x + two.x) / 2.0, (one.y + two.y) / 2.0),
            smallest: frame.smallest_factor(units_per_css_px),
        };
        let is_in = fingers.iter().all(|finger| frame.has(*finger));
        is_in.then(|| Drag::new(painter, ids, one, way))
    }

    /// The frame around several shapes, turned as they are
    pub fn turned(&self) -> Option<&Frame> {
        match &self.way {
            Way::Turn { turned, .. } => turned.as_ref(),
            _ => None,
        }
    }

    /// Shows the shapes as they are at a point, or for a pinch at a factor. `snaps`: it turns in steps
    pub fn show(&mut self, painter: &mut Painter, to: Point, snaps: bool) {
        let change = self.change(to, snaps);
        let first = self.first;
        if let Way::Turn { frame, turned, .. } = &mut self.way {
            *turned = frame.clone().map(|mut frame| {
                if let Some(change) = &change {
                    frame.matrix = change.of(&frame.matrix, first);
                }
                frame
            });
        }
        let change = change.as_ref();
        let shapes = self.shapes.iter().enumerate();
        let moved = shapes.filter_map(|(at, (number, shape))| {
            Some(Moved {
                number: *number,
                matrix: change?.of(matrix_of(&shape.value), first),
                shape: shape.clone(),
                goes_along: at >= self.selected,
            })
        });
        painter.set_dragged(moved.collect());
    }

    /// The patches to write. A shape that someone else removed, changed or froze since the press
    /// keeps what they wrote, and so do the others of its outermost group, so that a group never
    /// comes apart
    pub fn end(&self, store: &Store, painter: &Painter, to: Point, snaps: bool) -> Vec<Value> {
        let is_kept = |shape: &Arc<Shape>| {
            let now = store.find(shape.id());
            now.is_some_and(|now| Arc::ptr_eq(now, shape)) && !painter.is_frozen(shape)
        };
        let outermost = |shape: &Shape| path_of(shape).first().cloned();
        let shapes = self.shapes.iter().map(|(_, shape)| shape);
        let changed: Vec<_> = shapes.filter(|shape| !is_kept(shape)).collect();
        let groups: Vec<_> = changed.iter().filter_map(|one| outermost(one)).collect();
        self.patches(self.change(to, snaps), |shape| match outermost(shape) {
            _ if changed.is_empty() => true,
            Some(group) => !groups.contains(&group),
            None => is_kept(shape),
        })
    }

    fn patches(&self, change: Option<Change>, is_in: impl Fn(&Arc<Shape>) -> bool) -> Vec<Value> {
        let Some(change) = change else {
            return Vec::new();
        };
        let shapes = self.shapes.iter().map(|(_, shape)| shape);
        let shapes = shapes.filter(|shape| is_in(shape));
        let patch = |shape: &Arc<Shape>| {
            let matrix = change.of(matrix_of(&shape.value), self.first);
            let matrix = Value::Numbers(matrix.into());
            update(shape, Object::new(Vec::from([(key::TRANSFORM, matrix)])))
        };
        shapes.map(patch).collect()
    }

    fn change(&self, to: Point, snaps: bool) -> Option<Change> {
        match &self.way {
            Way::Move => Some(Change::By(to)),
            Way::Pinch { around, smallest } => Some(Change::Scale(smallest.max(to.x), *around)),
            Way::Resize {
                side,
                stays,
                off,
                smallest,
            } => {
                let along = (to - *off - *stays).dot(*side) / side.dot(*side);
                let factor = smallest.max(along);
                (factor != 1.0).then_some(Change::Scale(factor, *stays))
            }
            Way::Turn {
                around,
                handle_angle,
                ..
            } => {
                let mut by = angle(*around, to) - angle(*around, self.first);
                if snaps {
                    let steps = (handle_angle + by) / SNAPS_BY;
                    by = floor(steps + 0.5) * SNAPS_BY - handle_angle;
                }
                let (cos, sin) = (cos(by), sin(by));
                let Point { x, y } = *around;
                (by != 0.0).then_some(Change::Turn([
                    cos,
                    sin,
                    -sin,
                    cos,
                    x - cos * x + sin * y,
                    y - sin * x - cos * y,
                ]))
            }
        }
    }
}
