//! One sort for all lists. The one of the standard library is made anew for each kind of element,
//! which is several kilobytes of WebAssembly each time.

use alloc::vec::Vec;
use core::cmp::Ordering;

/// Keeps the order of equal elements
pub fn sort<T: Clone>(list: &mut Vec<T>, compare: impl Fn(&T, &T) -> Ordering) {
    let order = order_of(list.len(), &|a, b| compare(&list[a], &list[b]).is_gt());
    *list = order.into_iter().map(|at| list[at].clone()).collect();
}

/// Merges sorted runs of 1, 2, 4... places
fn order_of(count: usize, is_after: &dyn Fn(usize, usize) -> bool) -> Vec<usize> {
    let mut from: Vec<usize> = (0..count).collect();
    let mut to = Vec::with_capacity(count);
    let mut run = 1;
    while run < count {
        for both in from.chunks(2 * run) {
            let (mut a, mut b) = both.split_at(run.min(both.len()));
            // Most lists are nearly in order
            if let (Some(last), Some(first)) = (a.last(), b.first())
                && !is_after(*last, *first)
            {
                to.extend_from_slice(both);
                continue;
            }
            while let (Some(first), Some(second)) = (a.first(), b.first()) {
                if is_after(*first, *second) {
                    to.push(*second);
                    b = &b[1..];
                } else {
                    to.push(*first);
                    a = &a[1..];
                }
            }
            to.extend_from_slice(a);
            to.extend_from_slice(b);
        }
        core::mem::swap(&mut from, &mut to);
        to.clear();
        run *= 2;
    }
    from
}

#[test]
fn sorts_and_keeps_the_order_of_equal_ones() {
    for count in 0..70_u32 {
        let list = (0..count).map(|i| (i * 7919 % 13, i));
        let mut ours: Vec<_> = list.clone().collect();
        let mut theirs: Vec<_> = list.collect();
        sort(&mut ours, |a, b| a.0.cmp(&b.0));
        theirs.sort_by_key(|one| one.0);
        assert_eq!(ours, theirs);
    }
}
