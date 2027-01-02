//! Long work in parts. What waits is an `async` function: the compiler keeps its place.

use alloc::boxed::Box;
use core::future::{Future, poll_fn};
use core::pin::Pin;
use core::task::{Context, Poll, Waker};

/// Where the work may stop, which is about once for each row of the picture
pub fn pause() -> impl Future<Output = ()> {
    let mut is_back = false;
    poll_fn(move |_| {
        if core::mem::replace(&mut is_back, true) {
            Poll::Ready(())
        } else {
            Poll::Pending
        }
    })
}

/// Work that goes on only while it is asked to. Dropping it stops it
pub struct Task<T> {
    work: Pin<Box<dyn Future<Output = T>>>,
}

impl<T> Task<T> {
    pub(crate) fn new(work: impl Future<Output = T> + 'static) -> Self {
        Task {
            work: Box::pin(work),
        }
    }

    /// Goes on a little, as long as a row of the picture takes. `None` while there is more to do.
    /// Panics when it has given what it made before
    pub fn step(&mut self) -> Option<T> {
        let mut context = Context::from_waker(Waker::noop());
        match self.work.as_mut().poll(&mut context) {
            Poll::Ready(made) => Some(made),
            Poll::Pending => None,
        }
    }

    /// Does all of it at once
    pub fn finish(mut self) -> T {
        loop {
            if let Some(made) = self.step() {
                return made;
            }
        }
    }
}
