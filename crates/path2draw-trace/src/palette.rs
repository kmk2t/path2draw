//! The few inks of a drawing or a logo, and which of them each pixel has.

use crate::areas::find_areas;
use crate::color::{BOXES, Color, Sum, box_of, color_of, squared};
use crate::ink::{
    LEAST_CONTRAST, Pixels, Rgb, apart_from, border_of, flat_border, ink_on_paper, is_mostly_light,
    lay_on_backdrop,
};
use crate::layers::{COVERED, Colored, HALF_COVERED};
use crate::pause::pause;
use alloc::vec;
use alloc::vec::Vec;
use libm::{floor, rint};
use path2draw::sort::sort;

struct Picture {
    pixels: Pixels,
    /// The colors before the light on the paper was made even
    photo: Option<Vec<u8>>,
    empty: Vec<bool>,
    background: Option<Color>,
    /// Nothing else is paper: the other pixels all have ink
    empty_is_decided: bool,
}

const APART_COLORS: f64 = 48.0 * 48.0;
const FEWEST_PIXELS: f64 = 8.0;

/// A photo of a drawing, with the light on the paper made even
async fn photo_on_even_paper(
    mut pixels: Pixels,
    clear: Vec<bool>,
    smallest: f64,
) -> Option<Picture> {
    let mut papers = Vec::new();
    let may_be_lighter = !is_mostly_light(&pixels);
    let (ink, ink_is_lighter) = ink_on_paper(&pixels, may_be_lighter, Some(&mut papers)).await?;
    let areas = find_areas(&ink, pixels.width, smallest, None).await;
    let mut empty = clear;
    let photo = Some(pixels.data.clone());
    let flip = if ink_is_lighter { 255.0 } else { 0.0 };
    for (at, color) in pixels.data.as_chunks_mut::<4>().0.iter_mut().enumerate() {
        let paper = papers[at].max(1) as f64;
        for own in &mut color[..3] {
            let apart = (flip - *own as f64).abs() * 255.0 / paper;
            *own = rint((flip - apart.min(255.0)).abs()) as u8;
        }
        color[3] = 0;
        empty[at] |= areas.label[at] == 0;
        if at % pixels.width == 0 {
            pause().await;
        }
    }
    Some(Picture {
        pixels,
        photo,
        empty,
        background: Some([255.0 - flip; 3]),
        empty_is_decided: true,
    })
}

async fn picture_of(mut pixels: Pixels, smallest: f64) -> Option<Picture> {
    const MOSTLY: f64 = 0.6;
    let empty: Vec<bool> = pixels.colors().map(|own| own[3] < HALF_COVERED).collect();
    let (mut seen, mut clear) = (0, 0);
    for at in border_of(pixels.width, pixels.height) {
        seen += 1;
        clear += empty[at] as u32;
    }
    let background = if clear as f64 >= seen as f64 * MOSTLY {
        None
    } else {
        lay_on_backdrop(&mut pixels);
        pause().await;
        let Some(border) = flat_border(&pixels) else {
            return photo_on_even_paper(pixels, empty, smallest).await;
        };
        Some(color_of(border))
    };
    Some(Picture {
        pixels,
        photo: None,
        empty,
        background,
        empty_is_decided: false,
    })
}

/// Where the color is on the way from one color to another, and how far from it, squared
fn on_the_way(from: Color, to: Color, color: Color) -> (f64, f64) {
    let way = [0, 1, 2].map(|c| to[c] - from[c]);
    let length = squared(to, from);
    let length = if length == 0.0 { 1.0 } else { length };
    let along = (color[0] - from[0]) * way[0]
        + (color[1] - from[1]) * way[1]
        + (color[2] - from[2]) * way[2];
    let share = (along / length).clamp(0.0, 1.0);
    let at = [0, 1, 2].map(|c| from[c] + way[c] * share);
    (share, squared(at, color))
}

fn is_on_the_way(from: Color, to: Color, color: Color) -> bool {
    on_the_way(from, to, color).1 < APART_COLORS
}

fn mixed(from: Color, to: Color, share: f64) -> Color {
    [0, 1, 2].map(|c| from[c] + (to[c] - from[c]) * share)
}

pub fn nearest_of(palette: &[Color], color: Color, squared: impl Fn(Color, Color) -> f64) -> usize {
    let (mut best, mut least) = (0, f64::INFINITY);
    for (n, own) in palette.iter().enumerate() {
        let apart = squared(*own, color);
        if apart < least {
            (best, least) = (n, apart);
        }
    }
    best
}

#[derive(Clone, Copy)]
enum Side {
    Clear,
    Of(Color),
}

/// Alike colors together, in the order in which they came
struct Bins {
    place: Vec<u16>,
    sums: Vec<Sum>,
}

impl Bins {
    fn new() -> Self {
        Bins {
            place: vec![0; BOXES],
            sums: Vec::new(),
        }
    }

    fn add(&mut self, own: Rgb) {
        let place = &mut self.place[box_of(own)];
        if *place == 0 {
            self.sums.push(Sum::default());
            // At most 32,768 of them
            *place = self.sums.len() as u16;
        }
        self.sums[*place as usize - 1].add(Sum {
            count: 1.0,
            color: color_of(own),
        });
    }
}

impl Picture {
    fn color(&self, at: usize) -> Color {
        color_of(self.pixels.color(at))
    }

    fn is_inside_area(&self, x: usize, y: usize) -> bool {
        const SAME_AREA: u8 = 24;
        let Pixels { width, height, .. } = self.pixels;
        let colors = self.pixels.data.as_chunks::<4>().0;
        let own = colors[y * width + x];
        [y.saturating_sub(2), y, (y + 2).min(height - 1)]
            .iter()
            .all(|down| {
                [x.saturating_sub(2), x, (x + 2).min(width - 1)]
                    .iter()
                    .all(|across| {
                        let other = colors[down * width + across];
                        (0..4).all(|c| other[c].abs_diff(own[c]) <= SAME_AREA)
                    })
            })
    }

    fn side_at(&self, x: isize, y: isize) -> Option<Side> {
        let Pixels { width, height, .. } = self.pixels;
        if x < 0 || y < 0 || x >= width as isize || y >= height as isize {
            return None;
        }
        let at = y as usize * width + x as usize;
        Some(if self.empty[at] && !self.empty_is_decided {
            Side::Clear
        } else {
            Side::Of(self.color(at))
        })
    }

    fn is_middle_of_thin_line(&self, x: usize, y: usize) -> bool {
        const REACH: isize = 3;
        let own = self.color(y * self.pixels.width + x);
        let (x, y) = (x as isize, y as isize);
        let stands_out = |from: Option<Side>, to: Option<Side>| {
            let (Some(from), Some(to)) = (from, to) else {
                return false;
            };
            let is_unlike = |side| match side {
                Side::Clear => true,
                Side::Of(color) => squared(color, own) >= APART_COLORS,
            };
            is_unlike(from)
                && is_unlike(to)
                && match (from, to) {
                    (Side::Of(from), Side::Of(to)) => !is_on_the_way(from, to, own),
                    _ => true,
                }
        };
        stands_out(self.side_at(x - REACH, y), self.side_at(x + REACH, y))
            || stands_out(self.side_at(x, y - REACH), self.side_at(x, y + REACH))
    }

    /// The colors of the areas and those of thin lines. Notes which pixels are inside an area
    async fn sample(&self, inside: &mut [bool]) -> (Vec<Sum>, Vec<Sum>) {
        let (mut areas, mut lines) = (Bins::new(), Bins::new());
        let background = self.background.map(|color| color.map(|c| c as u8));
        for (at, is_inside) in inside.iter_mut().enumerate() {
            let (x, y) = (at % self.pixels.width, at / self.pixels.width);
            if x == 0 {
                pause().await;
            }
            if self.empty[at] {
                continue;
            }
            *is_inside = self.is_inside_area(x, y);
            let own = self.pixels.color(at);
            let is_paper = |color| (apart_from(own, color) as usize) < LEAST_CONTRAST;
            if background.is_some_and(is_paper) {
                continue;
            }
            if *is_inside {
                areas.add(own);
            } else if self.is_middle_of_thin_line(x, y) {
                lines.add(own);
            }
        }
        (areas.sums, lines.sums)
    }

    fn is_shade_of(&self, color: Color, ink: Color) -> bool {
        if squared(color, ink) < APART_COLORS {
            return true;
        }
        let Some(background) = self.background else {
            return false;
        };
        if is_on_the_way(background, ink, color) {
            return true;
        }
        let dark = background.map(|c| 255.0 - c);
        self.empty_is_decided && is_on_the_way(mixed(dark, ink, 0.5), ink, color)
    }

    fn is_in_other_light(&self, color: Color, ink: Color) -> bool {
        const DIMMEST: f64 = 0.75;
        let Some(background) = self.background.filter(|_| self.empty_is_decided) else {
            return false;
        };
        let is_dimmed = |color, ink| {
            on_the_way(mixed(background, ink, DIMMEST), ink, color).1 < APART_COLORS / 4.0
        };
        is_dimmed(color, ink) || is_dimmed(ink, color)
    }

    fn far_apart_colors(&self, bins: &[Sum], most: usize) -> Vec<Color> {
        const MOST_WORTH: f64 = 3.0 * 255.0 * 255.0;
        let colors: Vec<Color> = bins.iter().map(Sum::mean).collect();
        let from_background = |color: &Color| {
            let apart = |background| squared(*color, background);
            self.background.map_or(f64::INFINITY, apart)
        };
        let mut apart: Vec<f64> = colors.iter().map(from_background).collect();
        let mut chosen = Vec::new();
        while chosen.len() < most {
            let (mut best, mut score) = (None, 0.0);
            for (i, own) in apart.iter().enumerate() {
                let worth = bins[i].count * own.min(MOST_WORTH);
                if *own >= APART_COLORS && worth > score {
                    (best, score) = (Some(colors[i]), worth);
                }
            }
            let Some(color) = best else {
                break;
            };
            chosen.push(color);
            for (own, other) in apart.iter_mut().zip(&colors) {
                *own = own.min(squared(*other, color));
            }
        }
        chosen
    }

    /// The means of the colors that are nearest to each one, again and again
    fn settled(&self, bins: &[Sum], seeds: Vec<Color>) -> Vec<(Color, f64)> {
        const ROUNDS: usize = 6;
        let mut inks: Vec<(Color, f64)> = seeds.into_iter().map(|color| (color, 0.0)).collect();
        for _ in 0..ROUNDS {
            if inks.is_empty() {
                break;
            }
            let colors = inks.iter().map(|(color, _)| *color);
            let palette: Vec<Color> = self.background.into_iter().chain(colors).collect();
            let mut sums = vec![Sum::default(); palette.len()];
            for bin in bins {
                sums[nearest_of(&palette, bin.mean(), squared)].add(*bin);
            }
            let of_inks = sums.iter().skip(self.background.is_some() as usize);
            let used = of_inks.filter(|sum| sum.count > 0.0);
            inks = used.map(|sum| (sum.mean(), sum.count)).collect();
        }
        inks
    }

    fn colors_of_areas(&self, bins: &[Sum], most: usize) -> Vec<Color> {
        const WEAK: f64 = 0.15;
        let mut inks = self.settled(bins, self.far_apart_colors(bins, most));
        sort(&mut inks, |a, b| b.1.total_cmp(&a.1));
        let mut kept: Vec<(Color, f64)> = Vec::new();
        for (color, count) in inks {
            let is_paper = |background| squared(background, color) < APART_COLORS;
            if count < FEWEST_PIXELS || self.background.is_some_and(is_paper) {
                continue;
            }
            let is_taken = kept.iter().any(|(other, of_other)| {
                let is_weak = count < of_other * WEAK;
                squared(*other, color) < APART_COLORS
                    || self.is_in_other_light(color, *other)
                    || self.empty_is_decided && is_weak && self.is_shade_of(color, *other)
            });
            if !is_taken {
                kept.push((color, count));
            }
        }
        kept.into_iter().map(|(color, _)| color).collect()
    }

    async fn add_colors_of_thin_lines(&self, bins: &[Sum], inks: &mut Vec<Color>, most: usize) {
        let from = self.background.unwrap_or([255.0; 3]);
        let mut strongest_first: Vec<(Sum, Color)> =
            bins.iter().map(|bin| (*bin, bin.mean())).collect();
        sort(&mut strongest_first, |a, b| {
            squared(from, b.1).total_cmp(&squared(from, a.1))
        });
        let is_known = |color: Color, inks: &[Color]| {
            inks.iter().any(|ink| self.is_shade_of(color, *ink)) || is_blend_of_two(color, inks)
        };
        let mut rejected: Vec<Color> = Vec::new();
        for (_, color) in &strongest_first {
            if inks.len() >= most {
                return;
            }
            let is_alike = |other: &Color| squared(*other, *color) < APART_COLORS / 16.0;
            if is_known(*color, inks) || rejected.iter().any(is_alike) {
                continue;
            }
            pause().await;
            let mut alike = Sum::default();
            for (bin, other) in &strongest_first {
                if squared(*other, *color) < APART_COLORS {
                    alike.add(*bin);
                }
            }
            let mean = alike.mean();
            if alike.count >= 2.0 * FEWEST_PIXELS && !is_known(mean, inks) {
                inks.push(mean);
            } else {
                rejected.push(*color);
            }
        }
    }
}

fn is_blend_of_two(color: Color, inks: &[Color]) -> bool {
    inks.iter().enumerate().any(|(i, from)| {
        let others = &inks[i + 1..];
        others.iter().any(|to| is_on_the_way(*from, *to, color))
    })
}

/// Gives each pixel its inks
struct Labeling<'a> {
    picture: &'a Picture,
    inks: &'a [Color],
}

impl Labeling<'_> {
    fn nearest_ink(&self, color: Color) -> usize {
        nearest_of(self.inks, color, squared) + 1
    }

    fn is_far_from_every_ink(&self, color: Color) -> bool {
        self.inks
            .iter()
            .all(|ink| squared(*ink, color) >= APART_COLORS)
    }

    /// The ink that the color is a pale one of
    fn ink_paled_to(&self, color: Color) -> usize {
        match self.picture.background {
            Some(background) if self.is_far_from_every_ink(color) => {
                let apart = |ink, color| on_the_way(background, ink, color).1;
                nearest_of(self.inks, color, apart) + 1
            }
            _ => self.nearest_ink(color),
        }
    }

    /// This ink, or 0 when the background is nearer
    fn or_background(&self, color: Color, ink: usize) -> usize {
        match self.picture.background {
            Some(background)
                if !self.picture.empty_is_decided
                    && squared(background, color) <= squared(self.inks[ink - 1], color) =>
            {
                0
            }
            _ => ink,
        }
    }

    fn ink_at_edge(&self, color: Color, near: &[u8]) -> usize {
        if near.contains(&0) || near.is_empty() || !self.is_far_from_every_ink(color) {
            return self.ink_paled_to(color);
        }
        let beside: Vec<Color> = near.iter().map(|n| self.inks[*n as usize - 1]).collect();
        near[nearest_of(&beside, color, squared)] as usize
    }

    fn color_of_label(&self, label: usize) -> Option<Color> {
        if label == 0 {
            self.picture.background
        } else {
            Some(self.inks[label - 1])
        }
    }

    /// The two inks at an edge, and how much there is of the first, from the labels nearby
    fn at_edge(&self, at: usize, near: &[u8]) -> (usize, usize, f64) {
        const MIXED: f64 = 32.0 * 32.0;
        let color = self.picture.color(at);
        let (mut least, mut found) = (MIXED, None);
        for (i, from) in near.iter().enumerate() {
            for to in &near[i + 1..] {
                let (from, to) = (*from as usize, *to as usize);
                let colors = (self.color_of_label(from), self.color_of_label(to));
                if let (Some(a), Some(b)) = colors {
                    let (share, apart) = on_the_way(a, b, color);
                    if apart <= least {
                        (least, found) = (apart, Some((from, to, share)));
                    }
                }
            }
        }
        let (from, to, share) = found.unwrap_or_else(|| {
            let to = self.or_background(color, self.ink_at_edge(color, near));
            let from = if near.contains(&0) { 0 } else { to };
            let share = match (self.color_of_label(from), self.color_of_label(to)) {
                (Some(under), Some(over)) if from != to => {
                    on_the_way(under, over, color).0.max(0.5)
                }
                _ => 1.0,
            };
            (from, to, share)
        });
        let (mut major, mut minor) = if share >= 0.5 { (to, from) } else { (from, to) };
        let mut covered = share.max(1.0 - share);
        if self.picture.empty_is_decided && major == 0 {
            major = if minor != 0 {
                minor
            } else {
                self.nearest_ink(color)
            };
            (minor, covered) = (0, 0.5);
        }
        if self.picture.background.is_none() && major != 0 && near.contains(&0) {
            minor = 0;
            covered = (self.picture.pixels.data[at * 4 + 3] as f64 / 255.0).max(0.5);
        }
        (major, minor, covered)
    }

    async fn label(&self, inside: &[bool]) -> Colored {
        let Picture { pixels, empty, .. } = self.picture;
        let Pixels { width, height, .. } = *pixels;
        let mut first = vec![0_u8; inside.len()];
        let mut second = vec![0_u8; inside.len()];
        let mut share_of_first = vec![COVERED; inside.len()];
        let mut last = None;
        for at in 0..inside.len() {
            if at % width == 0 {
                pause().await;
            }
            if empty[at] || !inside[at] {
                continue;
            }
            let own = pixels.color(at);
            first[at] = match last {
                Some((color, label)) if color == own => label,
                _ => {
                    let color = color_of(own);
                    self.or_background(color, self.ink_paled_to(color)) as u8
                }
            };
            last = Some((own, first[at]));
        }
        let mut near = Vec::new();
        for at in 0..inside.len() {
            let (x, y) = (at % width, at / width);
            if x == 0 {
                pause().await;
            }
            if empty[at] || inside[at] {
                continue;
            }
            near.clear();
            for (dx, dy) in AROUND {
                let across = x.wrapping_add_signed(dx);
                let down = y.wrapping_add_signed(dy);
                if across >= width || down >= height {
                    continue;
                }
                let other = down * width + across;
                if (empty[other] || inside[other]) && !near.contains(&first[other]) {
                    near.push(first[other]);
                }
            }
            let (major, minor, covered) = self.at_edge(at, &near);
            (first[at], second[at]) = (major as u8, minor as u8);
            let share = floor(covered * COVERED as f64 + 0.5) as u8;
            share_of_first[at] = share.clamp(HALF_COVERED, COVERED - 1);
        }
        Colored {
            first,
            second,
            share_of_first,
            inks: self.inks.len(),
        }
    }
}

/// The eight pixels around at a distance of 1, then of 2 and of 4
const AROUND: [(isize, isize); 24] = {
    let mut around = [(0, 0); 24];
    let mut n = 0;
    while n < 24 {
        let far = 1 << (n / 8);
        let place = n as isize % 8;
        let place = if place < 4 { place } else { place + 1 };
        around[n] = ((place % 3 - 1) * far, (place / 3 - 1) * far);
        n += 1;
    }
    around
};

/// The inks of the pixels, and the pixels with what is behind them. `None` when there is no ink
pub async fn find_colors(
    pixels: Pixels,
    colors: usize,
    smallest: f64,
) -> Option<(Colored, Pixels)> {
    let picture = picture_of(pixels, smallest).await?;
    let mut inside = vec![false; picture.empty.len()];
    let (areas, lines) = picture.sample(&mut inside).await;
    let mut inks = picture.colors_of_areas(&areas, colors - 1);
    picture
        .add_colors_of_thin_lines(&lines, &mut inks, colors - 1)
        .await;
    if inks.is_empty() {
        return None;
    }
    let labeling = Labeling {
        picture: &picture,
        inks: &inks,
    };
    let colored = labeling.label(&inside).await;
    let Picture {
        mut pixels, photo, ..
    } = picture;
    if let Some(photo) = photo {
        pixels.data = photo;
    }
    Some((colored, pixels))
}
