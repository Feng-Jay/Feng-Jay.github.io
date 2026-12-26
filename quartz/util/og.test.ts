import assert from "node:assert/strict"
import { test } from "node:test"
import type { BuildCtx } from "./ctx"
import type { QuartzPluginData } from "../plugins/vfile"
import type { FilePath, FullSlug } from "./path"
import { renderSocialImage, socialImageInfo } from "./og"

const ctx = {
  argv: { serve: false },
  cfg: {
    configuration: {
      generateSocialImages: true,
      locale: "en-US",
      theme: { colors: { lightMode: { light: "#faf8f8", dark: "#2b2b2b" } } },
    },
  },
} as BuildCtx

const note: QuartzPluginData = {
  filePath: "content/ideas/年度总结.md" as FilePath,
  slug: "ideas/年度总结" as FullSlug,
  frontmatter: { title: "年度总结", description: "思考与生活" },
}

test("social cards render distinct Chinese glyphs in the title and description", async () => {
  const card = socialImageInfo(ctx, note)
  const render = (title: string, description: string) =>
    renderSocialImage(ctx.cfg.configuration, note, { ...card, title, description })

  // A missing font paints the same placeholder for different full-width characters.
  const png = await render("甲", "乙")
  assert.equal(png.toString("ascii", 1, 4), "PNG")
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630])
  assert.ok(!png.equals(await render("丙", "乙")), "missing Chinese glyphs in the title")
  assert.ok(!png.equals(await render("甲", "丁")), "missing Chinese glyphs in the description")
})

test("share images use stable ASCII paths and respect custom covers", () => {
  const card = socialImageInfo(ctx, note)
  assert.match(card.imageSlug!, /^static\/social-images\/[a-f0-9]+$/)
  assert.equal(socialImageInfo(ctx, note).imageSlug, card.imageSlug)
  const changed = { ...note, frontmatter: { title: "年度总结", socialDescription: "新摘要" } }
  assert.notEqual(socialImageInfo(ctx, changed).imageSlug, card.imageSlug)
  const custom = { ...note, frontmatter: { title: "年度总结", socialImage: "cover.jpg" } }
  assert.equal(socialImageInfo(ctx, custom).imageSlug, undefined)
  assert.equal(
    socialImageInfo({ ...ctx, argv: { ...ctx.argv, serve: true } }, note).imageSlug,
    undefined,
  )
})
