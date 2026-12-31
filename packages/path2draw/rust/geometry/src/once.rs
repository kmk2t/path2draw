use crate::arena::{give_back_top, is_top, take_top};
use core::alloc::{GlobalAlloc, Layout};
use core::ptr::copy_nonoverlapping;

struct Once;

#[global_allocator]
static ONCE: Once = Once;

unsafe impl GlobalAlloc for Once {
    unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
        take_top(layout.size().next_multiple_of(8))
    }

    unsafe fn dealloc(&self, at: *mut u8, layout: Layout) {
        if is_top(at, layout.size().next_multiple_of(8)) {
            give_back_top(at);
        }
    }

    unsafe fn realloc(&self, at: *mut u8, layout: Layout, size: usize) -> *mut u8 {
        unsafe {
            if is_top(at, layout.size().next_multiple_of(8)) {
                give_back_top(at);
                return take_top(size.next_multiple_of(8));
            }
            let to = self.alloc(Layout::from_size_align_unchecked(size, layout.align()));
            copy_nonoverlapping(at, to, layout.size().min(size));
            to
        }
    }
}
