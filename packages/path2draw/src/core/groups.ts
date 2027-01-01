import type { ShapeFilter, ShapeMotion } from "./types.ts";

/** What the groups of a shape have, by the id of the group. */
type OfGroups<T> = Readonly<Record<string, T>>;
export type GroupMotions = OfGroups<ShapeMotion>;
export type GroupFilters = OfGroups<readonly ShapeFilter[]>;

/** What the groups are worked out from: a `Shape` of the scene and a `ShapeData` both fit. */
export interface Member {
  readonly id: string;
  readonly groups?: readonly string[] | undefined;
  readonly groupMotions?: GroupMotions | undefined;
  readonly groupFilters?: GroupFilters | undefined;
  readonly hidden?: true;
  readonly locked?: true;
}

/** A group by its path: its id after those of the groups around it ("/" is in no id). */
export type Path = string;

/** The shapes of each group, in the order of the shapes. A group comes before those inside it. */
export type Groups<S extends Member> = ReadonlyMap<Path, readonly S[]>;

interface OwnOfGroups {
  groupMotions?: GroupMotions;
  groupFilters?: GroupFilters;
}

type Write = OwnOfGroups & {
  id: string;
  groups: string[];
  z?: { below: string };
};

const selectable = (shape: Member): boolean => !shape.hidden && !shape.locked;

const join = (around: Path | undefined, id: string): Path => (around ? `${around}/${id}` : id);

export const idOf = (path: Path): string => path.slice(path.lastIndexOf("/") + 1);

/** The groups of a shape, from the outermost in. */
export const pathsOf = ({ groups = [] }: Pick<Member, "groups">): Path[] =>
  groups.map((_, i) => groups.slice(0, i + 1).join("/"));

export function groupsOf<S extends Member>(shapes: readonly S[]): Groups<S> {
  const groups = new Map<Path, S[]>();
  for (const shape of shapes) {
    for (const path of pathsOf(shape)) {
      const members = groups.get(path);
      if (members) members.push(shape);
      else groups.set(path, [shape]);
    }
  }
  return groups;
}

export function motionOfGroup(members: readonly Member[], id: string): ShapeMotion | undefined {
  return members.map((shape) => ofGroup(shape.groupMotions, id)).find((motion) => motion);
}

export function filtersOfGroup(
  members: readonly Member[],
  id: string,
): readonly ShapeFilter[] | undefined {
  return members.map((shape) => ofGroup(shape.groupFilters, id)).find((filters) => filters);
}

const ofGroup = <T>(all: OfGroups<T> | undefined, id: string): T | undefined =>
  all && Object.hasOwn(all, id) ? all[id] : undefined;

export function onlyOfGroups<T>(
  all: OfGroups<T>,
  keep: (id: string) => boolean,
): OfGroups<T> | undefined {
  const kept = Object.entries(all).filter(([id]) => keep(id));
  return kept.length ? Object.fromEntries(kept) : undefined;
}

/** The motions and the filters of the groups of a shape, after these `kept` became the last of `next`. */
function ownIn(
  { groupMotions, groupFilters }: Member,
  next: readonly string[],
  kept: readonly Path[],
): OwnOfGroups {
  const around = next.length - kept.length;
  const moved = <T>(all: OfGroups<T> | undefined): OfGroups<T> | undefined => {
    const own = next.flatMap((id, i) => {
      const one = ofGroup(all, i < around ? id : idOf(kept[i - around] as Path));
      return one ? [[id, one] as const] : [];
    });
    return own.length ? Object.fromEntries(own) : undefined;
  };
  const motions = moved(groupMotions);
  const filters = moved(groupFilters);
  return { ...(motions && { groupMotions: motions }), ...(filters && { groupFilters: filters }) };
}

/**
 * The ids with the id of a group replaced by those of its shapes that `keep` takes (it stays as it
 * is when there are none). An id that a shape has means the shape. A shape of two of the groups, or
 * named beside its group, is there once.
 */
export function shapeIdsOf(
  shapes: readonly Member[],
  ids: readonly string[],
  keep: (shape: Member) => boolean = () => true,
): string[] {
  const own = new Set(shapes.map((shape) => shape.id));
  const listed = new Set<string>();
  const byGroup = new Set<string>();
  return ids.flatMap((id) => {
    const members = own.has(id) ? [] : shapes.filter((s) => s.groups?.includes(id) && keep(s));
    if (!members.length) {
      listed.add(id);
      return byGroup.has(id) ? [] : id;
    }
    const added = members.map((shape) => shape.id).filter((member) => !listed.has(member));
    for (const member of added) {
      listed.add(member);
      byGroup.add(member);
    }
    return added;
  });
}

/** What is given to a method: the shapes, and which groups are given whole. */
export interface Given<S extends Member> {
  readonly shapes: readonly S[];
  readonly groups: Groups<S>;
  whole(path: Path): boolean;
}

/**
 * The shapes with these ids, in the order of `shapes`, and the hidden and locked ones of each group
 * that is given whole: a group is, once all its shapes that can be selected are.
 */
export function given<S extends Member>(shapes: readonly S[], ids: Iterable<string>): Given<S> {
  const all = new Set(ids);
  const groups = groupsOf(shapes);
  const whole = (path: Path): boolean => {
    const members = groups.get(path) ?? [];
    const canBeSelected = members.filter(selectable);
    return (canBeSelected.length ? canBeSelected : members).every((shape) => all.has(shape.id));
  };
  for (const [path, members] of groups) {
    if (whole(path)) for (const shape of members) all.add(shape.id);
  }
  return { shapes: shapes.filter((shape) => all.has(shape.id)), groups, whole };
}

/**
 * Gives the ids for a shape whose groups are to be `kept`, inside `around`. Two groups that would
 * become one, as they get the same path, stay two: the later one gets a new id.
 */
function regrouping(groups: Groups<Member>, newId: () => string) {
  const taken = new Set(groups.keys());
  const pathNow = new Map<Path, Path>();
  return (kept: readonly Path[], around?: Path): string[] => {
    let parent = around;
    for (const path of kept) {
      let next = pathNow.get(path);
      if (!next) {
        next = join(parent, idOf(path));
        if (next !== path && taken.has(next)) next = join(parent, newId());
        taken.add(next);
        pathNow.set(path, next);
      }
      parent = next;
    }
    return parent ? parent.split("/") : [];
  };
}

/** What `drawing.group` writes, topmost shape first, and the id it returns. */
export function grouped(
  { shapes, groups, whole }: Given<Member>,
  newId: () => string,
): { id: string | null; writes: Write[] } {
  const [first] = shapes;
  if (!first || shapes.length < 2) return { id: null, writes: [] };
  const paths = shapes.map(pathsOf);
  const shared = pathsOf(first).filter((path, i) => paths.every((own) => own[i] === path));
  const around = shared.at(-1);
  if (around && whole(around)) return { id: idOf(around), writes: [] };
  const id = newId();
  const regroup = regrouping(groups, newId);
  const writes = shapes.map((shape, i): Write => {
    const above = shapes[i + 1];
    const kept = pathsOf(shape).slice(shared.length).filter(whole);
    const next = regroup(kept, join(around, id));
    return {
      id: shape.id,
      groups: next,
      ...ownIn(shape, next, kept),
      ...(above && { z: { below: above.id } }),
    };
  });
  return { id, writes: writes.reverse() };
}

/** What `drawing.ungroup` writes, and the ids it returns. */
export function ungrouped(
  { shapes, groups, whole }: Given<Member>,
  newId: () => string,
): { ids: string[]; writes: Write[] } {
  const undone = new Set<string>();
  const regroup = regrouping(groups, newId);
  const sizeOf = (path: Path = ""): number => groups.get(path)?.length ?? 0;
  const writes = shapes.flatMap((shape): Write[] => {
    const paths = pathsOf(shape);
    const size = sizeOf(paths.find(whole));
    if (size < 2) return [];
    const isUndone = (path: Path): boolean => whole(path) && sizeOf(path) === size;
    for (const path of paths.filter(isUndone)) undone.add(idOf(path));
    const kept = paths.filter((path) => !isUndone(path));
    const next = regroup(kept);
    return [{ id: shape.id, groups: next, ...ownIn(shape, next, kept) }];
  });
  return { ids: [...undone], writes };
}

/** Gives the groups of the copy of a shape: a group given whole, and those inside it, get a new id. */
export function groupsOfCopies(whole: (path: Path) => boolean, newId: () => string) {
  const ids = new Map<Path, string>();
  return (shape: Member): Omit<Write, "id" | "z"> => {
    const paths = pathsOf(shape);
    const groups = paths.map((path) => {
      if (!whole(path)) return idOf(path);
      const id = ids.get(path) ?? newId();
      ids.set(path, id);
      return id;
    });
    return { groups, ...ownIn(shape, groups, paths) };
  };
}

/**
 * What presses on `shape` select, from the outermost group in to the shape alone: of each level the
 * shapes that can be selected, without a level that has the same ones as the level around it.
 */
export function levelsOf<S extends Member>(groups: Groups<S>, shape: S): S[][] {
  const levels = pathsOf(shape).map((path) => (groups.get(path) ?? []).filter(selectable));
  return [...levels, [shape]].filter((level, i, all) => level.length !== all[i - 1]?.length);
}

/** The index of the innermost level that has all of the shapes and more; -1 for none. */
export const levelAround = <S extends Member>(
  levels: readonly S[][],
  shapes: readonly S[],
): number =>
  shapes.length
    ? levels.findLastIndex(
        (level) => level.length > shapes.length && shapes.every((shape) => level.includes(shape)),
      )
    : -1;

/** The parts of a selection: each group that is selected whole, and each shape beside them. */
export function partsOf<S extends Member>(groups: Groups<S>, selected: readonly S[]): S[][] {
  const left = new Set(selected);
  return selected.flatMap((shape) => {
    if (!left.has(shape)) return [];
    const part = levelsOf(groups, shape).find((level) => level.every((s) => left.has(s))) ?? [];
    for (const member of part) left.delete(member);
    return [part];
  });
}
