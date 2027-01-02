//! A number for the id of each shape. All versions of a drawing use the same one, so that a version
//! is a list and not a map.

use super::value::Text;
use crate::sort::sort;
use alloc::vec::Vec;

/// With fewer numbers than this, none is looked for that could be used again
const FEWEST: usize = 256;

#[derive(Default)]
pub struct Ids {
    texts: Vec<Option<Text>>,
    /// The numbers in the order of their texts
    sorted: Vec<u32>,
    free: Vec<u32>,
    /// With as many numbers as this, those that no version has are looked for
    sweep_at: usize,
}

impl Ids {
    fn place(&self, id: &[u8]) -> Result<usize, usize> {
        let text = |at: &u32| self.texts[*at as usize].as_ref().map(Text::bytes);
        self.sorted.binary_search_by(|at| text(at).cmp(&Some(id)))
    }

    pub fn find(&self, id: &[u8]) -> Option<u32> {
        self.place(id).ok().map(|at| self.sorted[at])
    }

    /// Numbers for the ids of a new drawing, which are all different, in their order
    pub fn of(ids: Vec<Text>) -> Self {
        let mut sorted = (0..ids.len() as u32).collect();
        let text = |at: &u32| ids[*at as usize].bytes();
        sort(&mut sorted, |a, b| text(a).cmp(text(b)));
        Ids {
            texts: ids.into_iter().map(Some).collect(),
            sorted,
            ..Ids::default()
        }
    }

    pub fn find_or_add(&mut self, id: &Text) -> u32 {
        let place = match self.place(id.bytes()) {
            Ok(at) => return self.sorted[at],
            Err(place) => place,
        };
        let number = self.free.pop().unwrap_or_else(|| {
            self.texts.push(None);
            self.texts.len() as u32 - 1
        });
        self.texts[number as usize] = Some(id.clone());
        self.sorted.insert(place, number);
        number
    }

    pub fn wants_sweep(&self) -> bool {
        self.free.is_empty() && self.texts.len() >= self.sweep_at.max(FEWEST)
    }

    /// Frees the numbers that `is_used` does not take
    pub fn sweep(&mut self, is_used: impl Fn(u32) -> bool) {
        let Ids {
            texts,
            sorted,
            free,
            ..
        } = self;
        sorted.retain(|number| {
            let used = is_used(*number);
            if !used {
                texts[*number as usize] = None;
                free.push(*number);
            }
            used
        });
        self.sweep_at = self.sorted.len() * 2;
    }
}
