//! Takes the drawing out of a module that has stopped halfway, by a bug or because there is no more
//! memory. Nothing here allocates: the bytes go through a place that is always there.

use crate::codec::{Out, write_number, write_object};
use crate::drawing::with_drawing;
use crate::once::OnlyThread;

const ROOM: usize = 1 << 16;
static WINDOW: OnlyThread<[u8; ROOM]> = OnlyThread::new([0; ROOM]);

/// A part of the bytes that are written
struct Window<'a> {
    room: &'a mut [u8; ROOM],
    start: usize,
    written: usize,
}

impl Out for Window<'_> {
    fn put(&mut self, bytes: &[u8]) {
        let from = self.start.saturating_sub(self.written).min(bytes.len());
        let to = (self.written + from).saturating_sub(self.start).min(ROOM);
        let count = (bytes.len() - from).min(ROOM - to);
        self.room[to..to + count].copy_from_slice(&bytes[from..from + count]);
        self.written += bytes.len();
    }
}

/// The number of bytes that `rescue` gives at once
#[unsafe(no_mangle)]
extern "C" fn rescue_room() -> usize {
    ROOM
}

#[unsafe(no_mangle)]
extern "C" fn rescue_place() -> *const u8 {
    WINDOW.with(|room| room.as_ptr())
}

/// All numbers of shapes are below it
#[unsafe(no_mangle)]
extern "C" fn rescue_end() -> u32 {
    with_drawing(|drawing| drawing.store.settled().end())
}

/// Puts the bytes of the shape with this number from `start` on in the place: its order and its
/// value. Gives how many bytes the shape has in all, 0 when there is none. A step that is open is
/// left out.
#[unsafe(no_mangle)]
extern "C" fn rescue(number: u32, start: usize) -> usize {
    with_drawing(|drawing| {
        let Some(shape) = drawing.store.settled().at(number) else {
            return 0;
        };
        WINDOW.with(|room| {
            let mut window = Window {
                room,
                start,
                written: 0,
            };
            write_number(&mut window, shape.born as f64);
            write_object(&mut window, &shape.value);
            window.written
        })
    })
}
