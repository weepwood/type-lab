# 第三方素材与许可

项目的 [MIT 许可](LICENSE) 适用于原创部分。分发时请保留所用素材及依赖的版权声明与许可。

| 内容 | 来源与随附声明 |
| --- | --- |
| 《兰亭序》神龙本 | [故宫博物院藏品介绍](https://www.dpm.org.cn/collection/handwriting/228279.html) · [Wikimedia Commons 扫描图](https://commons.wikimedia.org/wiki/File:LantingXu_Shenglongben.jpg) · [来源说明](assets/shenlong.txt)。扫描图标为 Public Domain Mark 1.0，卷面图像用于字形提取和对照。 |
| 楷书笔顺 | [Hanzi Writer Data](https://github.com/chanind/hanzi-writer-data) 2.0.1，源自 Make Me a Hanzi。© 1999 Arphic Technology Co., Ltd. [Arphic Public License](ARPHICPL.TXT)。构建时将 JSON 按码位分组并无损压缩，保留原数据及许可。 |
| 行草书字体 | [志莽行书](assets/wei.txt) · [流江毛笔草体](assets/liu.txt) |
| 其他内置字体 | [Source Serif 4](assets/serif.txt) · [Source Sans 3](assets/sans.txt) · [Playfair Display](assets/PlayfairDisplay.txt) · [Fraunces](assets/Fraunces.txt) · [JetBrains Mono](assets/mono.txt) · [Noto Sans SC](assets/sc.txt) |
| 字形排版 | [HarfBuzz](assets/hb.txt) · [Unicode](assets/unicode.txt) |

上表各字体附有 SIL Open Font License 1.1。字体项目地址见[使用指南](docs/guide.md#数据来源与边界)。用户自行导入的字体不随本仓库分发。

工作台构建会嵌入所用前端库的许可，包括 React、React DOM、Scheduler、Phosphor Icons、Tailwind CSS、harfbuzzjs、fflate 和 mp4-muxer。具体版本见 [package-lock.json](package-lock.json)，收集逻辑见 [build.mjs](build.mjs)。
