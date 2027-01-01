//! The places that JavaScript reads and writes: the input it writes, and the answer it reads. Each
//! keeps its room for the next call, unless one call made it big.

use crate::once::OnlyThread;
use alloc::vec::Vec;

const MOST_BYTES_KEPT: usize = 1 << 20;

static INPUT: OnlyThread<Vec<u8>> = OnlyThread::new(Vec::new());
static ANSWER: OnlyThread<Vec<u8>> = OnlyThread::new(Vec::new());
static PLACE: OnlyThread<[usize; 2]> = OnlyThread::new([0; 2]);

/// The address of room for `bytes` bytes of input
#[unsafe(no_mangle)]
extern "C" fn room(bytes: usize) -> *mut u8 {
    INPUT.with(|room| {
        if room.capacity() > MOST_BYTES_KEPT {
            *room = Vec::new();
        }
        if room.len() < bytes {
            room.resize(bytes, 0);
        }
        room.as_mut_ptr()
    })
}

/// Where the answer is: its address, and its length in bytes
#[unsafe(no_mangle)]
extern "C" fn answer() -> *const usize {
    PLACE.with(|place| {
        ANSWER.with(|answer| *place = [answer.as_ptr() as usize, answer.len()]);
        place.as_ptr()
    })
}

/// Gives the first `bytes` bytes of the input
pub fn with_input<T>(bytes: usize, read: impl FnOnce(&[u8]) -> T) -> T {
    INPUT.with(|input| read(&input[..bytes]))
}

/// Gives the place of the answer, empty
pub fn with_answer<T>(write: impl FnOnce(&mut Vec<u8>) -> T) -> T {
    ANSWER.with(|answer| {
        if answer.capacity() > MOST_BYTES_KEPT {
            *answer = Vec::new();
        }
        answer.clear();
        write(answer)
    })
}
