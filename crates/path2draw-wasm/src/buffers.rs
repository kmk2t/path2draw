//! The two places that JavaScript reads and writes: the input it writes, and the answer it reads.
//! Each keeps its room for the next call, unless one call made it big.

use alloc::vec::Vec;
use core::cell::UnsafeCell;

const MOST_BYTES_KEPT: usize = 1 << 20;

struct OnlyThread<T>(UnsafeCell<T>);

// The module has one thread: it is built without the threads of WebAssembly
unsafe impl<T> Sync for OnlyThread<T> {}

/// Numbers, so that the room is aligned for them
static INPUT: OnlyThread<Vec<f64>> = OnlyThread(UnsafeCell::new(Vec::new()));
static ANSWER: OnlyThread<Vec<f64>> = OnlyThread(UnsafeCell::new(Vec::new()));
static PLACE: OnlyThread<[usize; 2]> = OnlyThread(UnsafeCell::new([0; 2]));

/// The address of room for `bytes` bytes of input
#[unsafe(no_mangle)]
extern "C" fn room(bytes: usize) -> *mut f64 {
    let count = bytes.div_ceil(size_of::<f64>());
    // No function that borrows the input is running: JavaScript has called this one
    let room = unsafe { &mut *INPUT.0.get() };
    if room.capacity() * size_of::<f64>() > MOST_BYTES_KEPT {
        *room = Vec::new();
    }
    if room.len() < count {
        room.resize(count, 0.0);
    }
    room.as_mut_ptr()
}

/// Where the answer is: its address, and its length in bytes
#[unsafe(no_mangle)]
extern "C" fn answer() -> *const usize {
    PLACE.0.get() as *const usize
}

/// The first `bytes` bytes of the input
pub fn input(bytes: usize) -> &'static [u8] {
    // `room` is the only one that changes the input, and JavaScript calls it between the others
    let room = unsafe { &*INPUT.0.get() };
    let (_, all, _) = unsafe { room.align_to::<u8>() };
    &all[..bytes]
}

pub fn answer_with(numbers: &[f64]) {
    let answer = unsafe { &mut *ANSWER.0.get() };
    if answer.capacity() * size_of::<f64>() > MOST_BYTES_KEPT {
        *answer = Vec::new();
    }
    answer.clear();
    answer.extend_from_slice(numbers);
    unsafe { *PLACE.0.get() = [answer.as_ptr() as usize, size_of_val(numbers)] };
}
