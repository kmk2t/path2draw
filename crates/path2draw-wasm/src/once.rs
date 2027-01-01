use core::cell::UnsafeCell;

/// A value that lives as long as the module. The module has one thread: it is built without the
/// threads of WebAssembly.
pub struct OnlyThread<T>(UnsafeCell<T>);

unsafe impl<T> Sync for OnlyThread<T> {}

impl<T> OnlyThread<T> {
    pub const fn new(value: T) -> Self {
        OnlyThread(UnsafeCell::new(value))
    }

    /// No function of this crate calls `with` of one value inside itself, and JavaScript, which the
    /// module never calls, cannot come in between. There is no mark for "in use": after a trap it
    /// would stay, and the drawing could not be saved from the module any more.
    pub fn with<R>(&self, work: impl FnOnce(&mut T) -> R) -> R {
        work(unsafe { &mut *self.0.get() })
    }
}
