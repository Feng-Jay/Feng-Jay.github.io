import type { QuartzPluginData } from "../plugins/vfile"

// Use the same set of published articles in the directory and RSS feed.
export function isNote({ slug }: QuartzPluginData) {
  return !!slug && /^(ideas|reading|research)\//.test(slug) && !slug.endsWith("/index")
}
