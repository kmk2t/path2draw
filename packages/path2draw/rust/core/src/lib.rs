#![cfg_attr(target_arch = "wasm32", no_std)]
#![allow(clippy::missing_safety_doc)]
extern crate alloc;

mod erase;
mod stroke;
#[cfg(test)]
mod tests;

use alloc::vec::Vec;
use geometry::fit::{self, Cubic, Point, point};
use geometry::memory::{self, give, give_number, input};
use geometry::path::{self, Fault};
use stroke::Smoothing;

#[unsafe(no_mangle)]
pub extern "C" fn out() -> *const usize {
    memory::out_address()
}

#[unsafe(no_mangle)]
pub extern "C" fn reserve(bytes: usize) -> *mut u8 {
    memory::reserve(bytes)
}

fn give_box(numbers: Option<[f64; 4]>) {
    give_number(numbers.map_or(0, |numbers| numbers.to_vec().leak().as_ptr() as usize));
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn parse(d: *const u8, len: usize, without_arcs: bool) -> u32 {
    let (read, fault) = path::parse(unsafe { input(d, len) });
    give(if without_arcs {
        path::without_arcs(&read.list)
    } else {
        read.list
    });
    let Fault { code, index } = fault.unwrap_or(Fault { code: 0, index: 0 });
    give_number(index);
    code
}

const OF_STROKE: u32 = 1;
const WITH_TRANSFORM: u32 = 2;
const WITH_DATA: u32 = 4;

#[unsafe(no_mangle)]
pub unsafe extern "C" fn geometry(matrix: *const f64, len: usize, how: u32) -> bool {
    let source = unsafe { matrix.add(6) };
    let (mut list, fault) = if how & OF_STROKE != 0 {
        let points = unsafe { input(source, len) };
        (stroke::trace(points, &Smoothing::default()), None)
    } else {
        let (read, fault) = path::parse(unsafe { input(source as *const u8, len) });
        (read.list, fault)
    };
    if how & WITH_TRANSFORM != 0 {
        list = path::transform(&list, unsafe { input(matrix, 6) });
    }
    give_box(path::bounds(&list));
    if how & WITH_DATA != 0 {
        give(path::serialize(&list, 2));
    }
    fault.is_none()
}

/// The box of each of many paths. The input is the length of each path, then (when `moved`) for each
/// path whether it has a matrix and its 6 numbers, then the text of all the paths. The output has 5
/// numbers for each path: the code of its fault, and its box (NaN without one).
#[unsafe(no_mangle)]
pub unsafe extern "C" fn boxes(lengths: *const f64, count: usize, moved: bool) {
    const OF_A_MATRIX: usize = 7;
    let after_lengths = unsafe { lengths.add(count) };
    let lengths = unsafe { input(lengths, count) };
    let of_matrices = if moved { count * OF_A_MATRIX } else { 0 };
    let matrices = unsafe { input(after_lengths, of_matrices) };
    let mut text = unsafe { after_lengths.add(of_matrices) } as *const u8;
    let mut out = Vec::with_capacity(count * 5);
    for (i, &length) in lengths.iter().enumerate() {
        let (read, fault) = path::parse(unsafe { input(text, length as usize) });
        text = unsafe { text.add(length as usize) };
        let mut list = read.list;
        if let Some([has_one, matrix @ ..]) = matrices.get(i * OF_A_MATRIX..(i + 1) * OF_A_MATRIX)
            && *has_one != 0.0
        {
            list = path::transform(&list, matrix);
        }
        out.push(fault.map_or(0, |fault| fault.code) as f64);
        out.extend(path::bounds(&list).unwrap_or([f64::NAN; 4]));
    }
    give(out);
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn serialize(list: *const f64, len: usize, precision: u32) {
    give(path::serialize(unsafe { input(list, len) }, precision));
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn relative(list: *const f64, len: usize) {
    give(path::serialize_relative(unsafe { input(list, len) }));
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn transform(matrix: *const f64, len: usize) {
    give(path::transform(
        unsafe { input(matrix.add(6), len) },
        unsafe { input(matrix, 6) },
    ));
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn bounds(list: *const f64, len: usize) {
    give_box(path::bounds(unsafe { input(list, len) }));
}

const CURVED: u32 = 1;
const CLAMPED: u32 = 2;
const AS_DATA: u32 = 4;

#[unsafe(no_mangle)]
pub unsafe extern "C" fn stroke(xy: *const f64, len: usize, how: u32, ratio: f64) {
    let smoothing = Smoothing {
        curved: how & CURVED != 0,
        clamp: how & CLAMPED != 0,
        ratio,
    };
    let list = stroke::trace(unsafe { input(xy, len) }, &smoothing);
    if how & AS_DATA != 0 {
        give(path::serialize_spaced(&list));
    } else {
        give(list);
    }
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn fitted(xy: *const f64, len: usize, tolerance: f64) {
    give(stroke::fitted(unsafe { input(xy, len) }, tolerance));
}

fn give_curves(curves: &[Cubic]) {
    give(curves.iter().flatten().flat_map(|p| [p.x, p.y]).collect());
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn fit(ends: *const Point, len: usize, tolerance: f64, reach: usize) {
    let points = unsafe { input(ends.add(2), len / 2) };
    let ends = unsafe { input(ends, 2) };
    let mut curves = Vec::new();
    if points.len() > 1 {
        fit::fit(points, ends[0], ends[1], tolerance, reach, &mut curves);
    }
    give_curves(&curves);
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn arc(numbers: *const f64, turn: f64) {
    let numbers = unsafe { input(numbers, 9) };
    let (x, y, arc) = (numbers[0], numbers[1], &numbers[2..]);
    let (dx, dy) = (x - arc[5], y - arc[6]);
    let mut curves: Vec<Cubic> = Vec::new();
    if dx * dx + dy * dy != 0.0 {
        let mut from = point(x, y);
        path::arc_to_cubics(x, y, arc, turn, |[ax, ay, bx, by, x, y]| {
            curves.push([from, point(ax, ay), point(bx, by), point(x, y)]);
            from = point(x, y);
        });
    }
    give_curves(&curves);
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn join(cubics: *const Cubic) {
    let cubics = unsafe { input(cubics, 2) };
    give_curves(&[fit::join(&cubics[0], &cubics[1])]);
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn nearest(piece: *const f64, len: usize, x: f64, y: f64) -> f64 {
    erase::nearest(unsafe { input(piece, len) }, point(x, y))
}

fn give_chains(flat: Vec<f64>) {
    give_box(Some(erase::box_of(&flat)));
    give(flat);
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn path_chains(d: *const u8, len: usize) {
    give_chains(erase::chains_of_path(
        &path::parse(unsafe { input(d, len) }).0.list,
    ));
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn stroke_chains(xy: *const f64, len: usize) {
    let traced = stroke::trace(unsafe { input(xy, len) }, &Smoothing::default());
    give_chains(erase::chains_of_stroke(&traced));
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn cut(flat: *const f64, len: usize, x: f64, y: f64, r: f64) -> bool {
    let left = erase::cut(unsafe { input(flat, len) }, point(x, y), r);
    left.map(give_chains).is_some()
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn chains_points(flat: *const f64, len: usize) {
    give(erase::points_of(unsafe { input(flat, len) }));
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn chains_data(flat: *const f64, len: usize) {
    give(erase::data_of(unsafe { input(flat, len) }));
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn chains_flat(flat: *const f64, len: usize) -> bool {
    erase::is_flat(unsafe { input(flat, len) })
}
