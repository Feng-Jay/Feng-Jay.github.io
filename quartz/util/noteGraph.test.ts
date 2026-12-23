import assert from "node:assert/strict"
import test, { describe } from "node:test"
import type { QuartzPluginData } from "../plugins/vfile"
import { noteGraph } from "./noteGraph"
import type { FullSlug, SimpleSlug } from "./path"

function note(slug: string, tags?: string[], links?: string[]): QuartzPluginData {
  return {
    slug: slug as FullSlug,
    frontmatter: { title: slug.split("/").at(-1)!, tags },
    links: links as SimpleSlug[] | undefined,
  }
}

describe("noteGraph", () => {
  test("connects references only to other notes present in the archive", () => {
    const { nodes, links } = noteGraph([
      note("research/IR", [], ["research/IR", "research/missing", "reading/编译原理"]),
      note("reading/编译原理"),
    ])

    assert.equal(nodes.length, 2)
    assert.equal(links.length, 1)
    const [edge] = links
    assert.equal(edge.reference, true)
    assert.equal(edge.source.slug, "research/IR")
    assert.equal(edge.target.slug, "reading/编译原理")
    assert.equal(edge.target.label, "编译原理")
    assert.equal(edge.target.kind, "reading")
    assert.ok(nodes.every((node) => node.degree === 1))
  })

  test("creates a tag node only for tags shared by distinct notes", () => {
    const { nodes, links } = noteGraph([
      note("ideas/whyphd", ["思考", "思考", "人生", "人生"]),
      note("research/TSE1", ["思考", "论文"]),
    ])

    const tags = nodes.filter((node) => node.kind === "tag")
    assert.equal(tags.length, 1)
    assert.equal(tags[0].slug, "tags/思考")
    assert.equal(tags[0].label, "#思考")
    assert.equal(tags[0].degree, 2)
    assert.ok(links.every((edge) => !edge.reference && edge.target === tags[0]))
    assert.deepEqual(links.map((edge) => edge.source.slug).sort(), [
      "ideas/whyphd",
      "research/TSE1",
    ])
  })

  test("keeps isolated notes in a deterministic layout with room around the edges", () => {
    const notes = [note("research/IR", ["PL"]), note("research/CFG", ["PL"]), note("ideas/抽离")]
    const { nodes } = noteGraph(notes)
    assert.equal(nodes.find((node) => node.slug === "ideas/抽离")?.degree, 0)
    for (const { x, y } of nodes) {
      assert.ok(x >= 5 && x <= 95)
      assert.ok(y >= 10 && y <= 90)
    }
    assert.deepEqual(noteGraph(notes).nodes, nodes)
  })

  test("handles an empty archive and centers a single note", () => {
    assert.deepEqual(noteGraph([]), { nodes: [], links: [] })
    const { nodes, links } = noteGraph([note("reading/强风吹拂", ["跑步"])])
    assert.equal(links.length, 0)
    assert.equal(nodes.length, 1)
    assert.deepEqual([nodes[0].x, nodes[0].y], [50, 50])
  })
})
