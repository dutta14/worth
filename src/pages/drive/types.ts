import type { DriveFile, DriveFolder } from '../../api/modules/drive'

export type { DriveFile, DriveFolder }

/** Result of resolving a path against the tree */
export type ResolvedNode =
  | { kind: 'root'; folder: DriveFolder }
  | { kind: 'folder'; folder: DriveFolder; parents: DriveFolder[] }
  | { kind: 'file'; file: DriveFile; parent: DriveFolder; parents: DriveFolder[] }
  | { kind: 'notfound' }

export function resolvePathSegments(root: DriveFolder, segments: string[]): ResolvedNode {
  if (segments.length === 0) return { kind: 'root', folder: root }

  let current = root
  const parents: DriveFolder[] = []

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i]
    const isLast = i === segments.length - 1

    // Try matching a subfolder
    const sub = current.folders.find(f => f.slug === seg)
    if (sub) {
      parents.push(current)
      if (isLast) return { kind: 'folder', folder: sub, parents }
      current = sub
      continue
    }

    // On the last segment, try matching a file
    if (isLast) {
      const file = current.files.find(f => f.slug === seg)
      if (file) return { kind: 'file', file, parent: current, parents }
    }

    return { kind: 'notfound' }
  }

  return { kind: 'notfound' }
}
