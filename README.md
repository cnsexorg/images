# 山有木 · 图片站与图源

- `data/images.jsonl`：图片记录唯一源，当前 24 条，全部为 `cleared`。
- `assets/`：Web 衍生图，按 `stories/<slug>/` 存放 480/960 AVIF、WebP 与 1200×630 OG JPEG。
- 图片站 app：Astro，`publicDir` 直接指向 `assets`，因此图片 URL 与 JSONL 中的 `files` 路径一致。
- `manifest`：构建时生成，不提交。

## 本地构建

```bash
npm install
npm run build
```

当前输出 52 页：中英文图库首页、24 张图 × 中英文详情页、404。图片站详情页读取 `data/images.jsonl`，并按 `story_refs` 反查故事链接。

## 部署

`images.cnsex.org` 的 GitHub Pages 工作流在 `.github/workflows/deploy.yml`。由于 `publicDir` 指向 `assets`，CNAME 在构建后写入 `dist/CNAME`。
