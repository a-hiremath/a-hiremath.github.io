# a-hiremath.github.io

Personal site. Minimal [Jekyll](https://jekyllrb.com/), built and served by GitHub
Pages at <https://a-hiremath.github.io/>.

## Layout

| Path                      | What it is                                        |
| ------------------------- | ------------------------------------------------- |
| `index.html`              | Homepage                                          |
| `blog.html`               | Blog index (served at `/blog/`)                   |
| `_posts/YYYY-MM-DD-x.md`  | Blog posts (Markdown + front matter)              |
| `_layouts/`               | Page templates (`default`, `post`)                |
| `assets/style.css`        | All styling (no JS, no framework)                 |
| `_config.yml`             | Site config                                       |

## Writing a post

Add a Markdown file to `_posts/` named `YYYY-MM-DD-some-title.md`:

```markdown
---
layout: post
title: "Your title"
---

Your words here.
```

Commit and push to `main`; GitHub Pages rebuilds automatically (~1 min).

## Custom domain (later)

Add a `CNAME` file containing the domain, point the DNS at GitHub Pages, and
set the domain under Settings → Pages.
