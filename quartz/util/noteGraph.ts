import { forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY } from "d3"
import type { QuartzPluginData } from "../plugins/vfile"
import type { FullSlug } from "./path"

export interface NoteNode {
  slug: FullSlug
  label: string
  kind: string
  degree: number
  x: number
  y: number
}

interface NoteEdge {
  source: NoteNode
  target: NoteNode
  reference: boolean
}

// Lay out once at build time, so the small graph needs neither WebGL nor a running simulation.
export function noteGraph(notes: QuartzPluginData[]) {
  const bySlug = new Map<string, NoteNode>()
  const tags = new Map<string, NoteNode[]>()
  const links: NoteEdge[] = []
  function connect(source: NoteNode, target: NoteNode, reference: boolean) {
    links.push({ source, target, reference })
    source.degree++
    target.degree++
  }

  for (const { slug, frontmatter } of notes) {
    if (!slug || !frontmatter) continue
    const node = { slug, label: frontmatter.title, kind: slug.split("/")[0], degree: 0, x: 0, y: 0 }
    bySlug.set(slug, node)
    for (const tag of new Set(frontmatter.tags)) {
      if (!tags.has(tag)) tags.set(tag, [])
      tags.get(tag)!.push(node)
    }
  }

  for (const note of notes) {
    const source = bySlug.get(note.slug!)
    if (!source) continue
    for (const id of note.links ?? []) {
      const target = bySlug.get(id)
      if (target && target !== source) connect(source, target, true)
    }
  }

  for (const [tag, members] of tags) {
    if (members.length < 2) continue
    const slug = ("tags/" + tag) as FullSlug
    const node = { slug, label: "#" + tag, kind: "tag", degree: 0, x: 0, y: 0 }
    bySlug.set(slug, node)
    for (const member of members) connect(member, node, false)
  }

  const nodes = [...bySlug.values()]
  // Start in a deterministic spiral. A stronger vertical force fits the wide header.
  nodes.forEach((node, i) => {
    const r = 14 * Math.sqrt(i)
    node.x = r * Math.cos(i * 2.4)
    node.y = r * Math.sin(i * 2.4)
  })
  forceSimulation(nodes)
    .stop()
    .force("links", forceLink<NoteNode, NoteEdge>(links).distance(38).strength(0.8))
    .force("charge", forceManyBody().strength(-80))
    .force(
      "x",
      forceX<NoteNode>((n) => (n.kind === "research" ? -85 : n.kind === "tag" ? 0 : 85)).strength(
        (n) => (n.kind === "tag" ? 0.01 : 0.06),
      ),
    )
    .force("y", forceY().strength(0.22))
    .force("collide", forceCollide(14).iterations(3))
    .tick(220)

  // Edges and HTML anchors share a 0–100 coordinate system.
  for (const axis of ["x", "y"] as const) {
    const values = nodes.map((n) => n[axis])
    const low = Math.min(...values)
    const range = Math.max(...values) - low
    const margin = axis === "x" ? 5 : 10
    for (const n of nodes) {
      n[axis] = range ? +(margin + ((n[axis] - low) / range) * (100 - 2 * margin)).toFixed(2) : 50
    }
  }
  return { nodes, links }
}
