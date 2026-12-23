import { PageLayout, SharedLayout } from "./quartz/cfg"
import * as Component from "./quartz/components"
import { NotesFooter, NotesTop, NotesTrail } from "./quartz/components/NotesFrame"

// components shared across all pages
export const sharedPageComponents: SharedLayout = {
  head: Component.Head(),
  header: [],
  afterBody: [
    Component.Comments({
      provider: "giscus",
      options: {
        // from data-repo
        repo: "Feng-Jay/Feng-Jay.github.io",
        // from data-repo-id
        repoId: "R_kgDOH8cFTw",
        // from data-category
        category: "Announcements",
        // from data-category-id
        categoryId: "DIC_kwDOH8cFT84CoHp_",
      },
    }),
  ],
  footer: NotesFooter,
}

// The horizontal masthead uses Quartz's left slot so its search dialog retains keyboard support.
export const defaultContentPageLayout: PageLayout = {
  beforeBody: [
    NotesTrail,
    Component.ArticleTitle(),
    Component.ContentMeta({ showComma: false }),
    Component.TagList(),
  ],
  left: [NotesTop],
  right: [
    Component.Graph(),
    Component.TableOfContents(),
    Component.Backlinks({ hideWhenEmpty: false }),
  ],
}

export const defaultListPageLayout: PageLayout = {
  beforeBody: [NotesTrail, Component.ArticleTitle()],
  left: [NotesTop],
  right: [],
}
