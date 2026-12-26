# 本地 ComfyUI 三图合成（Qwen Image Edit 2509）

人像（图1：脸与身份）+ 服装（图2：款式、材质、颜色）+ 姿势（图3：动作与构图）→ 一张合成人物图。

## 所需模型（ComfyUI 官方 Comfy-Org/Qwen-Image_ComfyUI 仓库）

| 用途 | 文件 | 目录 | 大小 |
| --- | --- | --- | --- |
| 扩散模型 | `qwen_image_edit_2509_fp8_e4m3fn.safetensors` | `models/diffusion_models` 或 `models/unet` | 20.4 GB |
| 文本/视觉编码器 | `qwen_2.5_vl_7b_fp8_scaled.safetensors` | `models/text_encoders` | 9.4 GB |
| VAE | `qwen_image_vae.safetensors` | `models/vae` | 254 MB |
| 4 步加速 LoRA（2509 专用） | `Qwen-Image-Edit-2509-Lightning-4steps-V1.0-bf16.safetensors` | `models/loras` | 850 MB |

不需要任何自定义节点，ComfyUI 0.3.60 以上的内置节点即可（实测 0.43.0）。

## 工作流

`src/workflows/qwen_image_edit_2509_3img.api.json`（API 格式，可直接 `POST /prompt`，也可在合成台「导出 .json」）。

- `UNETLoader → LoraLoaderModelOnly(Lightning) → ModelSamplingAuraFlow(shift=3) → CFGNorm → KSampler(4 步, cfg=1, euler/simple)`，与官方模板一致。
- 三张图都送入 `TextEncodeQwenImageEditPlus`（视觉语言理解，按「图1/图2/图3」指代）。
- **只有人像和服装**通过 `ReferenceLatent` 作为像素级参考；姿势图只用于语义理解。
  实测如果把线稿人偶姿势图也作为像素参考，生成结果会照搬人偶的关节球和分块线条。
- 输出尺寸按姿势图比例缩放到约 1 MP（节点 10 的 `megapixels`）。
- cfg=1 时反向提示词不生效，「不要文字/水印」等要求写在正向提示词里。

旧的 Qwen-Image 2.1 预设仍保留，但需要另行安装 2.1 模型；合成台在提交前会检测并列出缺失的模型文件。

## 低显存方案：FLUX.2 klein 4B

合成台的「工作流模板」可选 FLUX.2 klein 4B 三图合成 / 双图姿态迁移，只用内置节点（实测 ComfyUI 0.49.3）。

| 用途 | 文件 | 目录 |
| --- | --- | --- |
| 扩散模型 | `flux-2-klein-4b-fp8.safetensors` | `models/diffusion_models` |
| 文本编码器 | `qwen_3_4b_fp4_flux2.safetensors` | `models/text_encoders` |
| VAE | `flux2-vae.safetensors` | `models/vae` |

- 4 步、cfg=1。RTX 4050 Laptop（6 GB 显存）实测：三图合成约 28 秒，单图转白模约 14 秒。
- 三张参考图都作为像素参考，姿势还原比较准确；手部、鞋袜和被遮挡的部分仍可能出错。
- 写真连拍使用 FLUX.2 时，姿势图排在第一张（图1 姿势、图2 人物、图3 服装）。FLUX.2 以第一张图为底图修改；服装图在前时，坐姿容易变成服装图的站姿。
- 默认分两步：第一步只用姿势与人像，人物穿素色衣服；第二步把服装换到第一步的结果上。三张图同时参考时，服装图的腿有时会混入画面。提示词中单独一行的 `---` 分隔两步，删除该行及之后的内容即为一步。
- 模型会逐线照搬姿势图的身体比例，只在提示词里写身高几乎没有作用。连拍因此先在浏览器里缩小姿势图的头（坐姿到 80%，站姿到 85%，仰视到 92%），直立的身体再收窄 8%。两步模式的第一步只从人像取脸，人像缩到 0.25 百万像素：头不会随之变大，每张也更快。
- 提示词不写年龄时，部分脸会显得 30 多岁；写「early twenties」后同一种子明显更年轻。模型会把年龄放大，写 60 岁看起来像 75 岁，所以「年长」写的是 50 岁。两步都要写，因为第二步会重画脸。
- 选组使用场景图时，场景作为最后一张参考图（两步为图3，一步且有服装图时为图4），缩到 1 百万像素，在连拍开始时自动加入工作流（节点 70），第二步只换服装、场景不变。每张多用约 10 秒。先拍人物、再单独换背景的做法效果差：人物会变小，还会多出手。
- 换角度：FLUX.2 klein 4B 几乎无法把线稿转向，坐姿朝向镜头的腿会消失或原样保留；从原照片直接生成侧面与斜侧则能转过去。俯视与仰视先在浏览器里按透视变形白模（近大远小），再让模型重绘，姿势保持得最好。重绘时只让模型描线，不提视角，否则坐姿会变成站姿；从照片转向时则必须写出姿势（如坐在地上）。提示词里不要写「镜头」，否则画面里会出现相机。
- 只写「不要皮肤」时，模型会给裸露的腿补上裤子；提取服装的提示词因此写明露出皮肤的地方保持空白。
- 照片转白模时只发送照片。同时发送画风示例图时，模型会照搬示例图的姿势。

写真连拍与合成台的「检测」会在所选内置工作流缺模型时，自动改用已安装模型的同类工作流。

## 本地运行

```bash
corepack pnpm install
corepack pnpm dev
```

打开 http://localhost:5173/studio，接口协议选「本地 ComfyUI」。
本地运行时 ComfyUI 地址填 `/comfy`（默认值）：Vite 把 `/comfy/*` 同源代理到 `http://127.0.0.1:8000`，
因此不需要修改 ComfyUI 的 `--enable-cors-header`。ComfyUI 在其他端口时：

```bash
COMFYUI_URL=http://127.0.0.1:8188 corepack pnpm dev
```

ComfyUI 在局域网或 VPN 内的另一台电脑时同样走代理，页面里的地址仍填 `/comfy`（对方的 ComfyUI 需以 `--listen` 启动）：

```bash
COMFYUI_URL=http://<电脑地址>:8188 corepack pnpm dev
```

直连（不经代理）时，ComfyUI 启动参数需要 `--enable-cors-header "<网页的来源>"`，该参数只能填一个来源。

## 显存与速度（RTX 4070 SUPER 12 GB / 32 GB 内存实测）

- 首次生成约 50 秒（含加载模型），之后每张约 25–30 秒。
- 20 GB 的 fp8 模型超过 12 GB 显存，ComfyUI 会自动部分卸载到内存，无需额外设置。
- 8 GB 显卡：把节点 10 的 `megapixels` 调到 0.6，关闭其他占用显卡的程序；显存不足时合成台会提示并调用 `/free` 释放显存。

## 已知限制

- 个别随机种子会在角落生成无意义的“标志”文字，换一个种子重新生成即可。
- 服装名称与图片不一致时（如名称写“牛仔”但图中是粉色），以图片为准，但不能保证每次都正确。

## 3D 人体（可选）：SAM 3D Body

- 模型：`Comfy-Org/sam-3d-body` 的 `detection/sam_3d_body_dinov3_bf16.safetensors`（2.8 GB），放在 `models/detection`。需要带有 `SAM3DBody_*` 节点的 ComfyUI；6 GB 显存可用，每个姿势约 5-30 秒。
- 先用两台很远的虚拟相机（正面与侧面）测量身体：肩与胯的关键点给出胸口朝向，轮廓给出尺寸与地面高度。之后的镜头以此为准，仰视的镜头不会低于地面。
- 照片为俯视或仰视时，按 35° 与 -15° 的常见角度校正；一张照片无法得知准确的角度。
- 线稿白模同样可以读取，所以图库姿势也能变成 3D 人体。
- 脚在画面外时，SAM 3D Body 会为看不到的腿编造站立的姿势。坐姿照片因此只取关节位置：看不到的腿改为与看得到的腿并拢，选择了视线方向时再转动头部，然后由浏览器直接按关节画出灰色人台与深度图（`src/lib/bodyFigure.ts`），不再经过 ComfyUI。让 SAM 3D Body 重新读取画好的人台会改变腿的位置。两条大腿都看不到时不使用 3D 人体。
- 3D 人体的灰模图直接作为姿势图发送，不再重绘线稿，也不再缩小头部。

## 空间测量（可选）：MoGe 2

- 模型：`Comfy-Org/MoGe` 的 `geometry_estimation/moge_2_vitl_normal_fp16.safetensors`（662 MB，MIT），放在 `models/geometry_estimation`。需要带有 `LoadMoGeModel` 与 `MoGeInference` 节点的 ComfyUI；每张背景约 5 秒，结果随背景保存。
- 从点云中找出地面（最低的大平面），得到镜头高度、俯仰角与焦距，再找出周围 0.4 米内没有障碍的空地。
- 还装有 SAM 3D Body 时，每个姿势的 3D 人体以 170 cm 的身高放在选定的空地上，用背景自己的镜头渲染并合成到背景图中，再作为图1发送给 FLUX.2 klein；此时不再加入节点 70 的场景图。坐姿与躺姿会先按坐处与脚跟的连线调平，贴合地面。
- 连拍开始时先完成所有姿势的 3D 摆放，再开始生图，避免显存中反复切换模型。
- 俯视与仰视的镜头位置与背景不同：先用测得的表面从新镜头重画背景，地面纹理向外延续，空缺处填入相近颜色，再由 FLUX.2 klein（单图）补全，最后把 3D 人体放进去。照片没有拍到的部分是推测的。每个视角约 20-30 秒，同一位置只做一次。
- 双人姿势不适用，沿用场景参考图。

## 自动描述（可选）：Qwen3-VL 4B

- 模型：`Comfy-Org/Qwen3-VL` 的 `text_encoders/qwen3vl_4b_fp8_scaled.safetensors`（5.24 GB，Apache 2.0），放在 `models/text_encoders`。需要带有 `TextGenerateV2` 节点的 ComfyUI（0.49.3 实测）；6 GB 显存可用，每张约 3-10 秒。
- 工作流：`CLIPLoader`（类型 `stable_diffusion`）、缩小到 0.6 百万像素的图片、`TextGenerateV2`（关闭思考；姿势关闭采样，服装与场景使用低温采样与 1.1 的重复惩罚，否则复杂的服装会不断重复）、`PreviewAny`。问题写在 `src/lib/describe.ts`。
- 常见的站姿、坐姿与跪姿描述准确；趴地后仰、下腰等少见姿势会认错，需要手动修改。
- 姿势照片还会多问两个问题：脚在画面内还是画面外，以及人物是否看着镜头。第二个问题使用放大的脸部截图，整张照片的回答不可靠；向左还是向右看模型常会说反，所以由使用者选择。

## 布光解析（可选）：Qwen3-VL 4B 与 MoGe 2

- 不需要新的模型。Qwen3-VL 回答光源、软硬、来自哪一侧、身后的光、背景亮度与人脸位置；直射光斑单独提问，放在一起时模型常会漏掉。
- 光的方向由计算得出：`MoGeInference` 与 `MoGeRender`（`normal_opengl`）给出脸部每一点的朝向，再寻找最能解释明暗的方向（`src/lib/lightFit.ts`）。脸上看不出方向时沿用模型的回答，页面会注明是估计值。
- 每张约 8-10 秒。目前用 7 张生成的人像与 1 张真实照片（以及它的镜像、裁剪、变暗、偏色与低画质版本）检验过，其他照片请对照检查。
- 修正照片不使用任何模型：比较两张照片的明暗分布与灰色部分的偏色（`src/lib/photoLook.ts`），脸不会被调得比参考照片更亮。
