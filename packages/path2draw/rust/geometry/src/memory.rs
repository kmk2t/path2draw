//! Memory and the calling convention.
//!
//! JavaScript calls `reserve(bytes)`, writes the input at the address it returns, and calls one
//! function. What the function made is described by `OUT`. In WebAssembly the next `reserve` throws
//! all of it away, so nothing is ever freed one by one and the allocator is a few instructions long.

use alloc::vec::Vec;
use core::ptr::{addr_of, addr_of_mut};

#[cfg(target_arch = "wasm32")]
pub use crate::arena::reserve;

#[cfg(not(target_arch = "wasm32"))]
pub fn reserve(bytes: usize) -> *mut u8 {
    alloc::vec![0u64; bytes.div_ceil(8)].leak().as_mut_ptr() as *mut u8
}

static mut OUT: [usize; 3] = [0; 3];

pub fn out_address() -> *const usize {
    addr_of!(OUT) as *const usize
}

pub fn give<T>(result: Vec<T>) {
    unsafe {
        let out = addr_of_mut!(OUT);
        (*out)[0] = result.as_ptr() as usize;
        (*out)[1] = result.len();
    }
    core::mem::forget(result);
}

pub fn give_number(n: usize) {
    unsafe { (*addr_of_mut!(OUT))[2] = n };
}

/// # Safety
/// `at` and `count` must describe input that JavaScript wrote after `reserve`.
pub unsafe fn input<T>(at: *const T, count: usize) -> &'static [T] {
    unsafe { core::slice::from_raw_parts(at, count) }
}
