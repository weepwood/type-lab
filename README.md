# 字体解剖室 · Type Lab

在浏览器里拆解字形、观察笔锋，或让一段自定义文字沿着贝塞尔曲线写出来。可以直接在线体验，也可以下载单个 HTML 文件离线使用。导入的字体留在本机。

## 在线演示

**[打开字体解剖室](https://weepwood.github.io/type-lab/)**　·　[查看运笔图谱](https://weepwood.github.io/type-lab/atlas.html)　·　[播放《兰亭序》全卷](https://weepwood.github.io/type-lab/scroll.html)

在线工作台首次打开只需约 0.86 MB 的资源（按解压后大小计算），可直接播放「永和九年」。切换字体、使用帖外字或查看汉字笔顺时，再加载需要的字体或数据分组。查看原卷时才加载高清扫描图。同一页面内已加载的资源会复用。

输入和字体解析都在浏览器内完成。在线版会向本站请求对应的字体及字形数据文件，请求路径可能反映所用字形的范围。需要完全断网使用时，请下载下方完整单文件版。

**[下载最新版](https://github.com/weepwood/type-lab/releases/latest)**　·　[使用指南](docs/guide.md)　·　[标注格式](docs/guide.md#运笔数据与复核)　·　[素材与许可](NOTICE.md)

![在神龙本「永」字的扫描图上观察分段、提笔与压力变化](docs/atlas.png)

## 离线下载

| 下载文件 | 能做什么 |
| --- | --- |
| [type-lab.html](https://github.com/weepwood/type-lab/releases/latest/download/type-lab.html) | 输入文字、导入字体，观察轮廓、控制点、骨架、字距与字重。切换逐字绘制、同步绘制、汉字笔顺、毛笔书法和行书书法，导出 SVG、独立网页或视频。 |
| [atlas.html](https://github.com/weepwood/type-lab/releases/latest/download/atlas.html) | 对照《兰亭序》神龙本扫描图，按字或编号查看行笔、提锋与压力曲线。反复查找「之」可逐个比较 20 种写法。 |
| [scroll.html](https://github.com/weepwood/type-lab/releases/latest/download/scroll.html) | 按原卷布局回放约 11 分 45 秒的书写过程。可以选列跳转、调速，或切换全卷与跟随视图。 |
| [demo.mp4](https://github.com/weepwood/type-lab/releases/latest/download/demo.mp4) | 约 48 秒的 1080p 演示，含「永和九年」、四个「之」、竖排集字和全卷缩览。 |

打开工作台后，试着输入「天朗气清」，换行输入「惠风和畅」，选择竖排。集字会优先匹配原帖中连续出现的字形，并标明需要其他字体补写的字。视频导出依赖浏览器的 WebCodecs 和 H.264 编码支持。

![兰亭序全卷回放](docs/scroll.png)

### 运笔是怎样得到的

项目按 28 列整理了 324 个字位，包含 206 个不同的字。AI 逐字对照静态扫描图标记引导点，再由程序沿墨迹校准路径，生成 2,595 个动画分段。笔锋和墨迹共用时间轴。原帖字位独立于楷书笔顺库。

静态摹本没有记录实际笔速、压力和交叠笔画的先后。图谱提供了一种可复核的推演，尚未经书法专家逐笔审定。尤其在重描、断墨处，动画分段与传统笔画数可能不同。

## 从源码运行

使用 Node.js 24 和 npm 11。在仓库根目录执行以下命令。

```sh
npm ci
npm run build
```

直接打开 `dist/index.html` 或 `dist/atlas.html`。构建使用随仓库提供的数据，无需安装 Python。测试与导出独立全卷网页需要 Playwright 的 Chromium。

```sh
npx playwright install chromium
npm test
npm run scroll
```

全卷文件写入 `dist/scroll.html`。在 Linux 环境中可用 `npx playwright install --with-deps chromium` 同时安装系统依赖。

## GitHub Pages 部署

[GitHub Actions](https://github.com/weepwood/type-lab/actions/workflows/test.yml) 分别测试两种构建。合并到 `main` 后，检查通过时会自动发布 `site/`。需要重新部署时，在 Actions 页面选择 `Run workflow` 并指定 `main`。在自己的仓库部署时，先在 Settings → Pages 中将来源选为 GitHub Actions，再将上面的演示链接改为自己的站点地址。

完成上面的构建和全卷导出后，运行以下命令验证在线版。用本地 HTTP 服务器预览 `site/`，或直接双击 `dist/` 中的离线版。

```sh
npm run build:pages
npm run test:pages
```

在线版将中文笔顺按每 64 个 Unicode 码位一组压缩，将《兰亭序》墨迹和运笔数据按列分组。字体按文件加载，首次切换到 Noto Sans SC 或需要它补字时约需 11 MB。测试会检查首页初始资源合计小于 1 MB、失败重试、快速切字、资源复用及离线导出。

## 参与开发

- [src](src) 包含工作台、字形引擎、动画与图谱。入口为 `main.jsx` 和 `atlas.js`。
- [notation](notation) 保留原卷分列、逐字参考点、修订和节奏标记。[tools](tools) 包含轮廓提取、轨迹编译与导出工具。
- [assets](assets) 保存字体、扫描图、许可及预编译数据。[tests](tests) 覆盖离线交互、导出、全部字位和小屏布局。

修订轨迹时，请在独立 Python 环境中执行 `python -m pip install -r tools/requirements.txt`。仅在重新分割原卷时运行 `python tools/extract-scroll.py`。修改运笔标注后运行 `python tools/compile-pen.py`、`npm run build` 和 `npm test`。提交修订时请注明字位编号和判断依据。

项目原创代码与标注采用 [MIT 许可](LICENSE)。第三方素材与依赖适用[各自的许可](NOTICE.md)。
