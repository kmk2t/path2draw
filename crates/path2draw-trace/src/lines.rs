//! Lines with a width, through the middle of what was drawn.

use crate::areas::Areas;
use crate::curves::{LONGEST_PATH, direction, is_straight, meeting_point, without_pixel_steps};
use crate::morph::Size;
use crate::pause::pause;
use alloc::string::String;
use alloc::vec;
use alloc::vec::Vec;
use libm::floor;
use path2draw::geometry::fit::{Point, fit, point};
use path2draw::geometry::path::{C, L, M, Path, Z, serialize_relative};
use path2draw::sort::sort;

pub struct Stroke {
    pub start: Point,
    pub d: String,
    /// In pixels
    pub length: usize,
    pub line_width: f64,
}

/// A part of the longer side of the picture
pub const WIDEST_LINE: f64 = 1.0 / 25.0;

const DEPTH_OF_ONE_PIXEL: u16 = 3;
const DEPTH_ACROSS_CORNER: u16 = 4;
/// How many points away from a corner the directions of its sides are measured
const REACH: isize = 8;
/// How many points of a corner thinning has moved
const CUT_OFF: usize = 3;
const STEPS_AT_ONCE: usize = 1024;
const MOST_ENDS: usize = 6;

/// The pixels with a margin of one pixel around them, so that each one has eight neighbors
struct Map {
    width: usize,
    area_at: Vec<u32>,
    /// The places that have ink
    inked: Vec<usize>,
}

impl Map {
    fn new(label: &[u32], size: Size) -> Self {
        let width = size.width + 2;
        let mut area_at = vec![0; width * (size.height + 2)];
        let mut inked = Vec::new();
        for (at, area) in label.iter().enumerate() {
            if *area != 0 {
                let place = (at / size.width + 1) * width + at % size.width + 1;
                area_at[place] = *area;
                inked.push(place);
            }
        }
        Map {
            width,
            area_at,
            inked,
        }
    }

    /// The eight places around, clockwise from the one above
    fn around(&self, at: usize) -> [usize; 8] {
        let (above, under) = (at - self.width, at + self.width);
        [
            above,
            above + 1,
            at + 1,
            under + 1,
            under,
            under - 1,
            at - 1,
            above - 1,
        ]
    }

    fn place(&self, at: usize) -> Point {
        let (x, y) = (at % self.width, at / self.width);
        point(x as f64 - 0.5, y as f64 - 0.5)
    }

    /// How far each place is from the edge of the ink, in thirds of a pixel
    fn depths(&self) -> Vec<u16> {
        let width = self.width;
        let mut depth = vec![0_u16; self.area_at.len()];
        for &at in &self.inked {
            let beside = depth[at - 1].min(depth[at - width]);
            let slanted = depth[at - width - 1].min(depth[at - width + 1]);
            depth[at] = (beside + DEPTH_OF_ONE_PIXEL).min(slanted + DEPTH_ACROSS_CORNER);
        }
        for &at in self.inked.iter().rev() {
            let beside = depth[at + 1].min(depth[at + width]);
            let slanted = depth[at + width + 1].min(depth[at + width - 1]);
            let nearer = (beside + DEPTH_OF_ONE_PIXEL).min(slanted + DEPTH_ACROSS_CORNER);
            depth[at] = depth[at].min(nearer);
        }
        depth
    }

    fn areas_too_thick_for_lines(&self, pixels: &[u32], depth: &[u16]) -> Vec<usize> {
        const TIMES_THE_USUAL: f64 = 3.0;
        const LEAST_LENGTH_TO_WIDTH: f64 = 2.0;
        const LEAST_OF_WIDE_ONES: f64 = 8.0;
        let long = self.width.max(self.area_at.len() / self.width) as f64;
        let mut deepest = vec![0_u16; pixels.len()];
        let mut middles = Vec::new();
        for &at in &self.inked {
            let own = depth[at];
            let deepest = &mut deepest[self.area_at[at] as usize];
            *deepest = own.max(*deepest);
            let beside = [at - 1, at + 1, at - self.width, at + self.width];
            if beside.iter().all(|near| own >= depth[*near]) {
                middles.push(own);
            }
        }
        let usual = median(middles) as f64;
        let is_thick = |area: &usize| {
            let deepest = deepest[*area] as f64;
            let across = 2.0 * deepest / DEPTH_OF_ONE_PIXEL as f64 - 1.0;
            let least = if across > long / 100.0 {
                LEAST_OF_WIDE_ONES
            } else {
                LEAST_LENGTH_TO_WIDTH
            };
            across > long * WIDEST_LINE
                || deepest > usual * TIMES_THE_USUAL
                || (pixels[*area] as f64) < across * across * least
        };
        (1..pixels.len()).filter(is_thick).collect()
    }

    /// Takes away the pixels at the edge until only lines of one pixel are left (Zhang and Suen)
    async fn thin(&self, mask: &mut [bool]) -> Vec<usize> {
        const PIXELS_AT_ONCE: usize = 8192;
        let of = |at: usize, mask: &[bool]| self.around(at).map(|near| mask[near]);
        let count = |around: [bool; 8]| around.iter().filter(|own| **own).count();
        let mut left: Vec<usize> = self.inked.iter().copied().filter(|at| mask[*at]).collect();
        loop {
            let before = left.len();
            for is_second_half in [false, true] {
                let mut gone = Vec::new();
                for (i, &at) in left.iter().enumerate() {
                    if i % PIXELS_AT_ONCE == 0 {
                        pause().await;
                    }
                    let around = of(at, mask);
                    let starts = (0..8).filter(|k| around[*k] && !around[(k + 7) % 8]);
                    if !(2..=6).contains(&count(around)) || starts.count() != 1 {
                        continue;
                    }
                    let [top, _, right, _, bottom, _, left, _] = around;
                    let stays = if is_second_half {
                        top && left && (right || bottom)
                    } else {
                        right && bottom && (top || left)
                    };
                    if !stays {
                        gone.push(at);
                    }
                }
                for at in &gone {
                    mask[*at] = false;
                }
                left.retain(|at| mask[*at]);
            }
            if left.len() == before {
                break;
            }
        }
        left.retain(|&at| {
            let around = of(at, mask);
            let is_step = count(around) <= 3
                && [0, 2, 4, 6]
                    .iter()
                    .any(|k| around[*k] && around[(k + 2) % 8] && !around[(k + 5) % 8]);
            mask[at] = !is_step;
            !is_step
        });
        left
    }

    /// Those between two nodes, which are where lines end or cross, and rings
    async fn branches(&self, mask: &[bool], line: &[usize]) -> Branches {
        let around = |at: usize| self.around(at).into_iter().filter(|near| mask[*near]);
        // By place, the number of the node from 1
        let mut node_at = vec![0_usize; mask.len()];
        let mut places = Vec::new();
        let mut nodes = 1;
        for (i, &at) in line.iter().enumerate() {
            if i % STEPS_AT_ONCE == 0 {
                pause().await;
            }
            let count = around(at).count();
            if count == 2 || node_at[at] != 0 {
                continue;
            }
            node_at[at] = nodes;
            let mut next = places.len();
            places.push(at);
            // All of a crossing is one node
            while count > 2 && next < places.len() {
                for near in around(places[next]) {
                    if node_at[near] == 0 && around(near).count() > 2 {
                        node_at[near] = nodes;
                        places.push(near);
                    }
                }
                next += 1;
            }
            nodes += 1;
        }

        let mut is_seen = vec![false; mask.len()];
        let follow = |start: usize, first: usize, is_seen: &mut [bool]| {
            let mut points = vec![start, first];
            let (mut before, mut at) = (start, first);
            loop {
                is_seen[at] = true;
                let mut nexts = around(at).filter(|next| *next != before);
                if let Some(end) = nexts.clone().find(|next| node_at[*next] != 0) {
                    points.push(end);
                    return points;
                }
                let Some(next) = nexts.find(|next| !is_seen[*next]) else {
                    return points;
                };
                points.push(next);
                (before, at) = (at, next);
            }
        };
        let mut all = Vec::new();
        for (i, &at) in places.iter().enumerate() {
            if i % STEPS_AT_ONCE == 0 {
                pause().await;
            }
            let node = node_at[at];
            for next in around(at) {
                let other = node_at[next];
                if other != 0 {
                    if other != node && at < next {
                        all.push(Branch::new(vec![at, next], [node, other]));
                    }
                } else if !is_seen[next] {
                    let points = follow(at, next, &mut is_seen);
                    let mut end = node_at[points[points.len() - 1]];
                    if end == 0 {
                        end = nodes;
                        nodes += 1;
                    }
                    all.push(Branch::new(points, [node, end]));
                }
            }
        }
        for &at in line {
            if is_seen[at] || node_at[at] != 0 {
                continue;
            }
            is_seen[at] = true;
            if let Some(next) = around(at).next() {
                let mut points = follow(at, next, &mut is_seen);
                points.push(at);
                all.push(Branch::new(points, [nodes, nodes]));
                nodes += 1;
            }
        }
        Branches { all, nodes }
    }

    /// At each node the two branches that go the straightest into each other are one line
    async fn link_straight_on(&self, Branches { all, nodes }: &mut Branches) {
        const COS_AT_CROSSING: f64 = 0.6;
        const COS_WHERE_TWO_MEET: f64 = -0.2;
        const NEAR: usize = 2;
        let mut meeting: Vec<Vec<(End, Point)>> = vec![Vec::new(); *nodes];
        for (i, branch) in all.iter().enumerate() {
            for side in [0, 1] {
                let last = branch.points.len() - 1;
                let at = |n: usize| {
                    let n = n.min(last);
                    self.place(branch.points[if side == 0 { n } else { last - n }])
                };
                let way = direction(at(NEAR), at(NEAR + REACH as usize));
                meeting[branch.nodes[side]].push((End { branch: i, side }, way));
            }
        }
        for (i, ends) in meeting.iter().enumerate() {
            if i % STEPS_AT_ONCE == 0 {
                pause().await;
            }
            if ends.len() > MOST_ENDS * 2 {
                continue;
            }
            let mut pairs = Vec::new();
            for (i, (a, way)) in ends.iter().enumerate() {
                let others = ends[i + 1..].iter();
                pairs.extend(others.map(|(b, other)| (*a, *b, -way.dot(*other))));
            }
            sort(&mut pairs, |p, q| q.2.total_cmp(&p.2));
            let least = if ends.len() == 2 {
                COS_WHERE_TWO_MEET
            } else {
                COS_AT_CROSSING
            };
            for (a, b, _) in pairs.iter().take_while(|pair| pair.2 >= least) {
                let is_free = |end: &End| all[end.branch].goes_on[end.side].is_none();
                if is_free(a) && is_free(b) {
                    all[a.branch].goes_on[a.side] = Some(*b);
                    all[b.branch].goes_on[b.side] = Some(*a);
                }
            }
        }
    }
}

/// The middle one
fn median(mut values: Vec<u16>) -> u16 {
    sort(&mut values, |a, b| a.cmp(b));
    values.get(values.len() / 2).copied().unwrap_or(0)
}

/// The first point of a branch, or for side 1 its last
#[derive(Clone, Copy)]
struct End {
    branch: usize,
    side: usize,
}

struct Branch {
    points: Vec<usize>,
    nodes: [usize; 2],
    /// The end of another one that is the same line
    goes_on: [Option<End>; 2],
}

impl Branch {
    fn new(points: Vec<usize>, nodes: [usize; 2]) -> Self {
        Branch {
            points,
            nodes,
            goes_on: [None; 2],
        }
    }

    fn thickness(&self, depth: &[u16]) -> f64 {
        let at = |n: usize| depth[self.points[n]];
        at(0).max(at(self.points.len() - 1)) as f64 / DEPTH_OF_ONE_PIXEL as f64
    }
}

struct Branches {
    all: Vec<Branch>,
    /// More than the number of any node
    nodes: usize,
}

impl Branches {
    fn ends_at_nodes(&self) -> Vec<usize> {
        let mut ends = vec![0; self.nodes];
        for node in self.all.iter().flat_map(|branch| branch.nodes) {
            ends[node] += 1;
        }
        ends
    }

    /// Thinning leaves short ones at the sides of a thick line
    fn drop_spurs(&mut self, depth: &[u16]) {
        const ROUNDS: usize = 2;
        for _ in 0..ROUNDS {
            let ends = self.ends_at_nodes();
            self.all.retain(|branch| {
                let [here, there] = branch.nodes.map(|node| ends[node] == 1);
                let long = branch.points.len() as f64;
                here == there || long > branch.thickness(depth) * 1.6 + 2.0
            });
        }
    }

    /// Where two lines cross, thinning makes two nodes with a short branch between them
    fn join_crossings(&mut self, depth: &[u16]) {
        let mut ends = self.ends_at_nodes();
        let mut joined_to: Vec<usize> = (0..self.nodes).collect();
        let node_of = |mut node: usize, joined_to: &[usize]| {
            while joined_to[node] != node {
                node = joined_to[node];
            }
            node
        };
        self.all.retain(|branch| {
            let [here, there] = branch.nodes.map(|node| node_of(node, &joined_to));
            let long = branch.points.len() as f64;
            if here == there
                || ends[here] < 3
                || ends[there] < 3
                || ends[here] + ends[there] - 2 > MOST_ENDS
                || long > branch.thickness(depth) * 2.0 + 1.0
            {
                return true;
            }
            joined_to[there] = here;
            ends[here] += ends[there] - 2;
            false
        });
        for branch in &mut self.all {
            branch.nodes = branch.nodes.map(|node| node_of(node, &joined_to));
        }
    }

    fn lines(&self) -> Vec<Vec<usize>> {
        let mut is_used = vec![false; self.all.len()];
        let walk = |start: End, is_used: &mut [bool]| {
            let mut line: Vec<usize> = Vec::new();
            let mut next = Some(start);
            while let Some(End { branch, side }) = next
                && !is_used[branch]
            {
                is_used[branch] = true;
                let Branch {
                    points, goes_on, ..
                } = &self.all[branch];
                let mut push = |at: &usize| {
                    if line.last() != Some(at) {
                        line.push(*at);
                    }
                };
                if side == 0 {
                    points.iter().for_each(&mut push);
                } else {
                    points.iter().rev().for_each(&mut push);
                }
                next = goes_on[1 - side];
            }
            line
        };
        let mut lines = Vec::new();
        for (branch, own) in self.all.iter().enumerate() {
            let side = own.goes_on.iter().position(Option::is_none);
            if let Some(side) = side
                && !is_used[branch]
            {
                lines.push(walk(End { branch, side }, &mut is_used));
            }
        }
        // What is left goes around
        for branch in 0..self.all.len() {
            if !is_used[branch] {
                let mut line = walk(End { branch, side: 0 }, &mut is_used);
                if line.first() != line.last() {
                    line.push(line[0]);
                }
                lines.push(line);
            }
        }
        lines
    }
}

fn corners_of(points: &[Point], is_closed: bool) -> Vec<usize> {
    /// `cos(50°)`
    const CORNER_COS: f64 = 0.6427876096865394;
    let count = points.len() as isize;
    if is_closed && count < 4 * REACH {
        return Vec::new();
    }
    let place = |i: isize| {
        let i = if is_closed { i.rem_euclid(count) } else { i };
        (0..count).contains(&i).then_some(i as usize)
    };
    let cos_at = |i: isize| match (place(i - REACH), place(i + REACH)) {
        (Some(before), Some(after)) => {
            let own = points[i as usize];
            direction(points[before], own).dot(direction(own, points[after]))
        }
        _ => 1.0,
    };
    let cos: Vec<f64> = (0..count).map(cos_at).collect();
    let cos_near = |i: isize| place(i).map_or(1.0, |i| cos[i]);
    let is_corner = |i: &usize| {
        let (own, i) = (cos[*i], *i as isize);
        own <= CORNER_COS && (1..=REACH).all(|k| cos_near(i - k) > own && cos_near(i + k) >= own)
    };
    (0..points.len()).filter(is_corner).collect()
}

fn corner_before_thinning(points: &[Point], i: usize, is_closed: bool) -> Point {
    const FARTHEST: f64 = 4.0;
    let cut_off = CUT_OFF as isize;
    let last = points.len() as isize - 1;
    let at = |by: isize| {
        let i = i as isize + by;
        points[if is_closed { i.rem_euclid(last) } else { i } as usize]
    };
    let own = at(0);
    let tip = meeting_point(at(-REACH), at(-cut_off), at(cut_off), at(REACH));
    if (tip - own).len() <= FARTHEST {
        tip
    } else {
        own
    }
}

fn path_of_line(line: &[usize], map: &Map, tolerance: f64, scale: f64) -> String {
    const NEAR: usize = 4;
    let mut path = Path::default();
    let mut push = |code, at: &[Point]| {
        let mut numbers = [0.0; 6];
        for (place, p) in numbers.as_chunks_mut::<2>().0.iter_mut().zip(at) {
            *place = [p.x * scale, p.y * scale];
        }
        path.push(code, &numbers[..2 * at.len()]);
    };
    let is_closed = line.len() > NEAR && line.first() == line.last();
    let mut points: Vec<Point> = line.iter().map(|at| map.place(*at)).collect();
    let mut breaks = vec![0];
    if is_closed {
        // From the first corner around to it again
        points.remove(0);
        let corners = corners_of(&points, true);
        let first = corners.first().copied().unwrap_or(0);
        points.rotate_left(first);
        points.push(points[0]);
        breaks.extend(corners.iter().skip(1).map(|corner| corner - first));
        if corners.is_empty() {
            breaks.clear();
        }
    } else {
        breaks.extend(corners_of(&points, false));
    }
    let is_round = breaks.is_empty();
    if is_round {
        breaks.push(0);
    }
    let last = points.len() - 1;
    breaks.push(last);
    let is_corner = |i: usize| i > 0 && i < last || is_closed && !is_round;
    let place_at = |i: usize| {
        if is_corner(i) {
            corner_before_thinning(&points, i, is_closed)
        } else {
            points[i]
        }
    };
    let start = place_at(0);
    push(M, &[start]);
    for ends in breaks.windows(2) {
        let [from, to] = [ends[0], ends[1]];
        let end = place_at(to);
        let first = from + if is_corner(from) { CUT_OFF } else { 1 };
        let behind = to - if is_corner(to) { CUT_OFF - 1 } else { 0 };
        let mut run = vec![place_at(from)];
        run.extend_from_slice(points.get(first..behind).unwrap_or(&[]));
        run.push(end);
        if !is_round && is_straight(&run, tolerance) {
            push(L, &[end]);
            continue;
        }
        for _ in 0..3 {
            run = without_pixel_steps(&run);
        }
        let near = NEAR.min(run.len() - 1);
        let (leaving, arriving) = if is_round {
            let before = points.iter().rev().nth(NEAR).copied().unwrap_or(start);
            let through = direction(before, points.get(NEAR).copied().unwrap_or(start));
            (through, through * -1.0)
        } else {
            let before = run[run.len() - 1 - near];
            (direction(run[0], run[near]), direction(end, before))
        };
        let mut cubics = Vec::new();
        fit(&run, leaving, arriving, tolerance, CUT_OFF, &mut cubics);
        for cubic in &cubics {
            push(C, &cubic[1..]);
        }
    }
    if is_closed {
        push(Z, &[]);
    }
    serialize_relative(&path.list)
}

/// Several when the path would be too long
fn paths_of_line(line: &[usize], map: &Map, tolerance: f64, scale: f64, out: &mut Vec<String>) {
    let d = path_of_line(line, map, tolerance, scale);
    if d.len() <= LONGEST_PATH {
        out.push(d);
        return;
    }
    let middle = line.len() / 2;
    paths_of_line(&line[..=middle], map, tolerance, scale, out);
    paths_of_line(&line[middle..], map, tolerance, scale, out);
}

/// Gives also the areas that are too thick to be a line
pub async fn find_lines(
    areas: &Areas,
    size: Size,
    tolerance: f64,
    scale: f64,
) -> (Vec<Stroke>, Vec<usize>) {
    const HALF_PIXELS_AT_EDGES: f64 = 0.7;
    let map = Map::new(&areas.label, size);
    pause().await;
    let depth = map.depths();
    pause().await;
    let mut thick = map.areas_too_thick_for_lines(&areas.pixels, &depth);
    let mut is_drawn = vec![false; areas.pixels.len()];
    for area in &thick {
        is_drawn[*area] = true;
    }
    let mut mask: Vec<bool> = map
        .area_at
        .iter()
        .map(|area| *area != 0 && !is_drawn[*area as usize])
        .collect();
    pause().await;
    let middle = map.thin(&mut mask).await;
    let mut branches = map.branches(&mask, &middle).await;
    pause().await;
    branches.drop_spurs(&depth);
    branches.join_crossings(&depth);
    pause().await;
    map.link_straight_on(&mut branches).await;
    let mut strokes = Vec::new();
    for line in branches.lines() {
        pause().await;
        is_drawn[map.area_at[line[0]] as usize] = true;
        let depths = line.iter().map(|at| depth[*at]).collect();
        let across = 2.0 * median(depths) as f64 / DEPTH_OF_ONE_PIXEL as f64;
        let width = (across - HALF_PIXELS_AT_EDGES).max(1.0);
        let line_width = floor(width * scale * 10.0 + 0.5) / 10.0;
        let mut paths = Vec::new();
        paths_of_line(&line, &map, tolerance, scale, &mut paths);
        strokes.extend(paths.into_iter().map(|d| Stroke {
            start: map.place(line[0]),
            d,
            length: line.len(),
            line_width,
        }));
    }
    thick.extend((1..is_drawn.len()).filter(|area| !is_drawn[*area]));
    (strokes, thick)
}
