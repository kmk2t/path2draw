use core::arch::wasm32::{memory_grow, memory_size};
use core::ptr::addr_of;

const PAGE: usize = 65536;

unsafe extern "C" {
    static __heap_base: u8;
}

static mut TOP: usize = 0;

fn take(from: usize, size: usize) {
    let end = from + size;
    let have = memory_size(0) * PAGE;
    if end > have && memory_grow(0, (end - have).div_ceil(PAGE)) == usize::MAX {
        core::arch::wasm32::unreachable();
    }
    unsafe { TOP = end };
}

pub fn take_top(size: usize) -> *mut u8 {
    let at = unsafe { TOP };
    take(at, size);
    at as *mut u8
}

pub fn is_top(at: *mut u8, size: usize) -> bool {
    at as usize + size == unsafe { TOP }
}

pub fn give_back_top(at: *mut u8) {
    unsafe { TOP = at as usize };
}

#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! {
    core::arch::wasm32::unreachable()
}

pub fn reserve(bytes: usize) -> *mut u8 {
    let base = (addr_of!(__heap_base) as usize).next_multiple_of(16);
    take(base, bytes.next_multiple_of(16));
    base as *mut u8
}
