//! What to draw, in which order and in which part of the canvas. What draws it is outside: here are
//! only lists of shapes and boxes.

pub mod color;
pub mod layers;
pub mod order;

use crate::geometry::Box4;
use crate::motion::Motions;
use crate::motion::frame::{Live, Node, Now, Seeing};
use crate::motion::look::Colors;
use crate::scene::history::{Moved, Shown, Store};
use crate::scene::table::{Shape, Table};
use crate::scene::value::{Object, Text, Value, key};
use crate::sort::sort;
use crate::svg::element::Element;
use crate::svg::motions::{drawn_boxes, export_box};
use crate::svg::render::{Options, Scene, render};
use crate::tools::hit::{Ends, hits, hits_item};
use alloc::sync::Arc;
use alloc::vec;
use alloc::vec::Vec;
use layers::{Frame, Layers, Step};
use order::{Item, Ordered};

/// A list of ids that is asked often
#[derive(Default)]
pub(crate) struct IdSet(Vec<Text>);

impl IdSet {
    pub fn new(mut ids: Vec<Text>) -> Self {
        sort(&mut ids, |a, b| a.bytes().cmp(b.bytes()));
        IdSet(ids)
    }

    /// Whether the shape is one of them
    pub fn names(&self, shape: &Shape) -> bool {
        !self.0.is_empty() && self.has(shape.id())
    }

    pub fn has(&self, id: &[u8]) -> bool {
        self.0.binary_search_by(|one| one.bytes().cmp(id)).is_ok()
    }
}

/// What a canvas shows of a drawing, besides what is written
#[derive(Default)]
pub struct Painter {
    /// What stays while the draft changes
    held: Vec<Shown>,
    draft: Vec<Shown>,
    going_along: IdSet,
    /// What a drag moves, in the place of a draft
    dragged: Vec<Moved>,
    frozen: IdSet,
    /// The drawing with the draft, and the one without it
    shown: Option<[Arc<Table>; 2]>,
    ordered: Ordered,
    layers: Layers,
    /// The motions, and the version they are of
    motions: Motions,
    moved: Option<Arc<Table>>,
    colors: Colors,
    /// What moves while the drawing is edited, and what did a moment ago, where a second press is
    /// still meant for
    live: Option<[Option<Live>; 2]>,
}

impl Painter {
    /// Shows patches that are not written. They leave a shape alone that is hidden or locked, unless
    /// it is `going_along` with others, and one that is frozen.
    pub fn set_draft(&mut self, draft: Vec<Value>, going_along: Vec<Text>) {
        self.draft = draft.into_iter().map(Shown::new).collect();
        self.going_along = IdSet::new(going_along);
        self.dragged = Vec::new();
        self.shown = None;
    }

    /// As `set_draft`, for shapes that only get another transform
    pub fn set_dragged(&mut self, dragged: Vec<Moved>) {
        self.set_draft(Vec::new(), Vec::new());
        self.dragged = dragged;
    }

    /// As `set_draft`, for patches that come before those of the draft, and stay when it changes
    pub fn hold_draft(&mut self, held: Vec<Value>) {
        self.held = held.into_iter().map(Shown::new).collect();
        self.shown = None;
    }

    /// The shapes that someone else is editing now
    pub fn freeze(&mut self, ids: Vec<Text>) {
        self.frozen = IdSet::new(ids);
        self.shown = None;
    }

    /// The pictures of the canvas are gone, or do not show what they should
    pub fn forget_pictures(&mut self) {
        self.layers.forget();
    }

    /// The drawing with the draft
    pub fn shown(&mut self, store: &mut Store) -> Arc<Table> {
        if let Some([shown, base]) = &self.shown
            && Arc::ptr_eq(base, store.now())
        {
            return shown.clone();
        }
        let may_change = |patch: &Object, shape: Option<&Shape>| {
            let Some(shape) = shape else {
                return patch.get(&key::OP).is("put");
            };
            patch.get(&key::OP).is("put")
                || !self.frozen.names(shape)
                    && (shape.is_touchable() || self.going_along.names(shape))
        };
        let may_move = |moved: &Moved, shape: &Shape| {
            (moved.goes_along || shape.is_touchable()) && !self.frozen.names(shape)
        };
        let drafts = [&mut self.held[..], &mut self.draft];
        let shown = store.with_draft(drafts, may_change, &self.dragged, may_move);
        self.shown = Some([shown.clone(), store.now().clone()]);
        shown
    }

    /// Whether a tool may change the shape: it is not hidden, locked or frozen
    pub fn is_free(&self, shape: &Shape) -> bool {
        shape.is_touchable() && !self.is_frozen(shape)
    }

    pub fn is_frozen(&self, shape: &Shape) -> bool {
        self.frozen.names(shape)
    }

    /// Gets `ordered` ready. `is_drafted`: with the draft
    pub fn order(&mut self, store: &mut Store, is_drafted: bool) {
        let version = if is_drafted {
            self.shown(store)
        } else {
            store.now().clone()
        };
        self.order_version(&version);
    }

    fn order_version(&mut self, version: &Arc<Table>) {
        self.ordered.show(version);
        if self.live.is_some() {
            self.get_motions_ready(version);
        }
    }

    /// `ordered` is of this version
    fn get_motions_ready(&mut self, version: &Arc<Table>) {
        let is_ready = self.moved.as_ref();
        if is_ready.is_some_and(|moved| Arc::ptr_eq(moved, version)) {
            return;
        }
        self.motions = Motions::new(&self.ordered, &self.motions, &mut self.colors);
        self.moved = Some(version.clone());
    }

    /// The motions of the drawing. `is_drafted`: with the draft
    pub fn motions(&mut self, store: &mut Store, is_drafted: bool) -> &Motions {
        self.order(store, is_drafted);
        if let Some(version) = self.ordered.version().cloned() {
            self.get_motions_ready(&version);
        }
        &self.motions
    }

    /// Lets the shapes move while the tools work: what they meet is what is seen
    pub fn set_live(&mut self, live: Option<[Option<Live>; 2]>) {
        self.live = live;
    }

    /// The shapes as the tools see them, after `order`. `None` while nothing moves
    pub fn seeing(&self) -> Option<Seeing<'_>> {
        let [now, before] = self.live.as_ref()?;
        Some(Seeing::new(&self.motions, [now.as_ref(), before.as_ref()]))
    }

    /// The colors that only a browser reads, to `learn` before the next frame
    pub fn missing_colors(&self) -> &[Text] {
        &self.colors.missing
    }

    /// What the canvas shows at a time of the version that `motions` got ready
    pub fn frame(&mut self, now: Now) -> Vec<Node> {
        self.motions.frame(now, None)
    }

    /// These shapes where they are while the others are edited
    pub fn live_frame(&mut self, items: &[Item]) -> Vec<Node> {
        let live = self.live.as_ref().and_then(|[now, _]| now.as_ref());
        self.motions.frame(Now { play: None, live }, Some(items))
    }

    /// The SVG of the version that `order` got ready, and `motions` for a drawing that is to play
    pub fn svg(&mut self, options: &Options) -> Result<Option<Element>, f64> {
        let Some(table) = self.ordered.version() else {
            return Ok(None);
        };
        let scene = Scene {
            table,
            ordered: &self.ordered,
            motions: &mut self.motions,
            colors: &mut self.colors,
        };
        render(scene, options)
    }

    /// The drawing as its exports show it: the part of it, and the shapes from the lowest
    pub fn at_rest(&mut self, store: &mut Store) -> (Box4, Vec<Item>) {
        self.order(store, false);
        let items = self.ordered.seen(&[]).into_owned();
        (export_box(store.now(), drawn_boxes(&items)), items)
    }

    pub fn learn(&mut self, colors: Vec<(Text, color::Rgba)>) {
        self.colors.learn(colors);
        self.motions = Motions::default();
        self.moved = None;
    }

    pub fn is_live(&self) -> bool {
        self.live.is_some()
    }

    pub fn ordered(&self) -> &Ordered {
        &self.ordered
    }

    /// The number of the topmost shape that is hit, of those that a press may change
    pub fn pick(
        &mut self,
        store: &Store,
        selected: &[Text],
        at: [f64; 2],
        tolerance: f64,
    ) -> Option<u32> {
        self.order_version(store.now());
        let seeing = self.seeing();
        let is_hit = |item: &&Item| {
            let moved = seeing.as_ref().and_then(|seeing| seeing.shape(item.number));
            let is_hit = match moved {
                Some(seen) => hits(&seen, Ends::OfStyle, at, tolerance),
                None => hits_item(item, Ends::OfStyle, at, tolerance),
            };
            is_hit && self.is_free(&item.shape)
        };
        let item = self.ordered.pressable(selected).find(is_hit)?;
        Some(item.number)
    }

    /// Adds to `steps` what to do to show the drawing. Whether it is shown scaled, and so not sharp:
    /// then it is to be drawn again once the zoom rests.
    pub fn draw(
        &mut self,
        steps: &mut Vec<Step>,
        store: &mut Store,
        selected: &[Text],
        frame: &Frame,
    ) -> bool {
        let shown = self.shown(store);
        self.order_version(&shown);
        let live = self.live.as_ref().and_then(|[now, _]| now.as_ref());
        let moving = live.map(|live| {
            let live = Some(live);
            self.motions.moving(Now { play: None, live })
        });
        let moves = |item: &Item| {
            let place = self.motions.place_of(item);
            place
                .zip(moving.as_ref())
                .is_some_and(|(at, moving)| moving[at])
        };
        let base = store.pressed_on();
        let is_as_written = Arc::ptr_eq(base, &shown);
        // What a press or a draft changes, it changes again on each move
        let mut is_changed = vec![false; shown.end() as usize];
        shown.changes(base, &mut |number, _, new| {
            if new.is_some() {
                is_changed[number as usize] = true;
            }
        });
        let is_live = |item: &Item| {
            is_changed[item.number as usize] || !is_as_written && item.is_faint || moves(item)
        };
        let items = self.ordered.seen(selected);
        let moves: Option<&dyn Fn(&Item) -> bool> = moving.as_ref().map(|_| &moves as _);
        self.layers.draw(steps, &items, frame, &is_live, moves)
    }
}
