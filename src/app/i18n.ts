export const languages = { zh: "简体中文", en: "English", ja: "日本語", es: "Español" };
export type Lang = keyof typeof languages;

export function rememberLanguage(code: string) {
  if (!Object.hasOwn(languages, code)) return;
  try {
    document.cookie = "film_lang=" + code + "; Path=/; Max-Age=31536000; SameSite=Lax";
  } catch {
    /* The explicit language route works without cookies. */
  }
}

export function detectLanguage() {
  if (typeof window === "undefined") return "en";
  let saved: string | undefined;
  try {
    saved = document.cookie.match(/(?:^|; )film_lang=(\w+)/)?.[1];
  } catch {
    /* cookies disabled */
  }
  const preferences = [
    location.pathname.split("/")[1],
    saved,
    document.documentElement.dataset.ssrLanguage,
    ...(navigator.languages ?? [navigator.language]),
  ];
  for (const pref of preferences) {
    const id = pref?.toLowerCase().split("-")[0];
    if (id && Object.hasOwn(languages, id)) return id as Lang;
  }
  return "en";
}
export const lang = detectLanguage();

// Chinese product copy, English, Japanese and Spanish. IDs, history targets,
// serialized values and shader modes are independent of the display locale.
const copy: Record<string, [string, string, string]> = {
  有新版本: ["Update available", "新しいバージョン", "Actualización disponible"],
  刷新更新: ["Reload", "再読み込み", "Recargar"],
  稍后: ["Later", "後で", "Más tarde"],
  薄膜工作台: ["Film studio", "フィルム編集", "Editor de película"],
  "拖动塑形，双指缩放或平移。导出透明膜可单独保存当前的反光和阴影。": [
    "Drag to shape. Pinch to zoom and pan. The overlay PNG keeps highlights and shadows on transparency.",
    "ドラッグで変形、2本指でズーム・移動。透明PNGには反射と影だけを保存します。",
    "Arrastra para moldear. Usa dos dedos para ampliar y mover. La capa PNG conserva reflejos y sombras.",
  ],
  预览模式: ["Preview", "プレビュー", "Vista"],
  纯纹理: ["Film", "素材", "Capa"],
  覆膜: ["Wrap", "包装", "Funda"],
  对比: ["Split", "比較", "Dúo"],
  原图: ["Original", "元画像", "Original"],
  示例底图: ["Source", "サンプル", "Imagen"],
  "添加底图 · 按住 B 对照原图": [
    "Add photo · Hold B for original",
    "画像を追加 · B 長押しで元画像",
    "Añadir foto · Mantén B para ver el original",
  ],
  拖动画布调整分界线: ["Drag the divider", "境界線をドラッグ", "Arrastra la división"],
  "左侧覆膜，右侧原图。导出保留对比效果，隐藏分界线。": [
    "Wrapped on the left. The divider is hidden on export.",
    "左側にフィルムを表示。境界線は書き出されません。",
    "La izquierda muestra el efecto. La línea no se exporta.",
  ],
  试用示例底图: ["Try a photo", "サンプルを試す", "Prueba una imagen"],
  "底图 · 按住 B 查看原图": [
    "Photo · Hold B for original",
    "画像 · B 長押しで元画像",
    "Imagen · Mantén B para comparar",
  ],
  草莓: ["Berries", "いちご", "Fresas"],
  杂志: ["Magazine", "雑誌", "Revista"],
  海报: ["Poster", "ポスター", "Cartel"],
  海鲜: ["Seafood", "魚介", "Marisco"],
  上传: ["Upload", "読み込む", "Subir"],
  画布工具: ["Shape on canvas", "変形ツール", "Moldear en el lienzo"],
  拉伸: ["Pull", "引く", "Tirar"],
  扭转: ["Twist", "ねじる", "Girar"],
  压痕: ["Crease", "折り目", "Plegar"],
  压贴: ["Press", "密着", "Presionar"],
  鼓起: ["Lift", "浮かす", "Elevar"],
  "压贴让底图变清晰，鼓起让它逐渐虚化。": [
    "Press for a sharper print. Lift to soften it.",
    "密着させると下の絵柄が鮮明になり、浮かすとぼけます。",
    "Presiona para enfocar la imagen o elévala para difuminarla.",
  ],
  抚平: ["Smooth", "ならす", "Alisar"],
  纹理预设: ["Film presets", "質感プリセット", "Acabados"],
  唱片封套: ["Sleeve", "レコード袋", "Funda"],
  拉伸保鲜膜: ["Stretch", "ラップ", "Estirable"],
  揉皱薄膜: ["Crinkle", "しわ", "Arrugada"],
  流动褶纹: ["Flow", "流れ", "Fluida"],
  旋涡薄膜: ["Swirl", "渦", "Remolino"],
  包装袋: ["Packaging", "包装袋", "Envoltorio"],
  膜下虚化: ["Depth blur", "奥行きぼかし", "Desenfoque por profundidad"],
  表面颗粒: ["Surface grain", "表面の粒子", "Grano superficial"],
  自封袋: ["Zip bag", "ジップ袋", "Bolsa zip"],
  随机纹理: ["Randomize", "ランダム", "Aleatoria"],
  "导出透明膜 PNG": ["Overlay PNG", "透明膜 PNG", "Solo capa PNG"],
  覆膜强度: ["Intensity", "フィルムの強さ", "Intensidad"],
  褶皱密度: ["Fold density", "しわの密度", "Densidad"],
  纹理与封边: ["Texture & seal", "質感と圧着", "Textura y sellado"],
  张力: ["Tension", "張力", "Tensión"],
  细褶强度: ["Fine wrinkles", "細かいしわ", "Arrugas finas"],
  纹路方向: ["Direction", "方向", "Dirección"],
  封边宽度: ["Seam width", "圧着幅", "Ancho del borde"],
  封条粗细: ["Zip thickness", "ジップの太さ", "Grosor del cierre"],
  随机种子: ["Seed", "シード", "Semilla"],
  导出抗锯齿: ["Export antialiasing", "書き出しのアンチエイリアス", "Suavizado al exportar"],
  "仅在导出时启用，16× 可改善细密高光，耗时较长。": [
    "Export only. 16× smooths fine reflections at a higher rendering cost.",
    "書き出し専用。16× は細い反射を滑らかにしますが、時間がかかります。",
    "Solo al exportar. 16× suaviza los reflejos y tarda más.",
  ],
  关闭: ["Off", "オフ", "No"],
  局部塑形: ["Brush settings", "ブラシ設定", "Pincel"],
  "拉伸与压痕沿笔迹变形，扭转以落笔点为圆心。Shift 拖动抚平，Alt 或 ⌥ 拖动转动光源，Esc 取消当前笔画。最多保留 64 笔。":
    [
      "Pull and crease follow the stroke. Twist rotates around its start. Shift smooths, Alt rotates light, Esc cancels. Up to 64 strokes.",
      "引く・折り目は軌跡に沿い、ねじりは始点を中心に回転。Shift でならす、Alt で照明、Esc で中止。最大64筆。",
      "Estirar y plegar siguen el trazo. Girar usa el inicio como centro. Mayús alisa, Alt mueve la luz y Esc cancela. Hasta 64 trazos.",
    ],
  作用半径: ["Brush radius", "半径", "Radio"],
  塑形笔画: ["Strokes", "ストローク", "Trazos"],
  移除上一笔: ["Remove last", "最後の一筆を削除", "Quitar último"],
  清除局部修改: ["Clear strokes", "すべて消去", "Borrar trazos"],
  光照与折射: ["Light & refraction", "光と屈折", "Luz y refracción"],
  光源方向: ["Light angle", "光の角度", "Ángulo de luz"],
  光泽度: ["Gloss", "光沢", "Brillo"],
  贴合底图: ["Surface contact", "密着度", "Contacto"],
  "根据底图的明暗变化估计表面起伏。平面印刷品可调至 0%。": [
    "Estimate relief from the photo. Set to 0% for flat prints.",
    "画像の明暗から凹凸を推定します。平面には 0% を推奨。",
    "Estima el relieve a partir de la foto. Usa 0% para impresos planos.",
  ],
  折射强度: ["Refraction", "屈折率", "Refracción"],
  反光颜色: ["Highlight color", "反射色", "Color del reflejo"],
  底图: ["Photo", "元画像設定", "Imagen"],
  "拖入自己的图片可预览薄膜覆盖效果。": [
    "Drop a photo to preview the wrap.",
    "画像をドロップしてプレビュー。",
    "Arrastra una foto para ver el efecto.",
  ],
  示例提亮: ["Sample brightness", "明るさ", "Luminosidad"],
  示例对比度: ["Sample contrast", "コントラスト", "Contraste"],
  示例饱和度: ["Sample saturation", "彩度", "Saturación"],
  适配方式: ["Fit", "配置", "Ajuste"],
  完整显示: ["Contain", "全体", "Encajar"],
  裁切填满: ["Cover", "全面", "Rellenar"],
  匹配底图尺寸: ["Match photo size", "画像サイズに合わせる", "Usar tamaño de imagen"],
  背景: ["Background", "背景", "Fondo"],
  背景颜色: ["Background color", "背景色", "Color del fondo"],
  语言: ["Language", "言語", "Idioma"],
  按住看原图: ["Hold for original", "長押しで元画像", "Ver original"],
  操作指南: ["Controls", "操作ガイド", "Gestos"],
  拖动塑形: ["Drag to shape", "ドラッグで変形", "Arrastra para moldear"],
  双指缩放与移动: ["Pinch & pan", "2本指で拡大・移動", "Zoom con dos dedos"],
  平移: ["Pan", "移動", "Mover"],
  打光: ["Light", "照明", "Luz"],
  取消笔画: ["Cancel stroke", "中止", "Cancelar trazo"],
  拖动分界线: ["Drag to compare", "仕切りをドラッグ", "Arrastra para comparar"],
  按住对比: ["Hold to compare", "長押しで比較", "Mantén para comparar"],
  使用统计: ["Usage analytics", "利用状況の分析", "Estadísticas de uso"],
  停用统计: ["Off", "オフ", "Desactivar"],
  启用统计: ["On", "オン", "Activar"],
  安装应用: ["Install app", "アプリをインストール", "Instalar aplicación"],
  示例: ["Sample", "サンプル", "Ejemplo"],
  上传底图: ["Upload photo", "画像を読み込む", "Subir imagen"],
  调整光源: ["Move light", "光源の移動", "Mover luz"],
  调整分界线: ["Move divider", "仕切りの移動", "Mover división"],
  "图形上下文已中断，请刷新页面。": [
    "Graphics interrupted. Reload the page.",
    "描画が中断されました。ページを再読み込みしてください。",
    "Se interrumpió la vista. Recarga la página.",
  ],
  着色器无法编译: [
    "Shader compilation failed.",
    "シェーダーのコンパイルに失敗しました。",
    "No se pudo compilar el sombreador.",
  ],
  着色器无法链接: [
    "Shader linking failed.",
    "シェーダーのリンクに失敗しました。",
    "No se pudo enlazar el sombreador.",
  ],
  "正在恢复图形上下文…": ["Restoring graphics…", "描画を復元中…", "Recuperando gráficos…"],
  "无法读取图片，请重新选择文件。": [
    "Image unavailable. Try another file or reconnect.",
    "画像を開けません。接続またはファイルを確認してください。",
    "No se pudo abrir la imagen. Comprueba la conexión o el archivo.",
  ],
  "请等预览加载后再导出。": [
    "Wait for the preview to load.",
    "読み込みが完了するまでお待ちください。",
    "Espera a que se cargue la vista.",
  ],
  "导出失败，请降低分辨率重试。": [
    "Export failed. Try a smaller size.",
    "解像度を下げて再試行してください。",
    "No se pudo exportar. Reduce la resolución.",
  ],
  "请先选择底图。": ["Choose a photo first.", "先に画像を選択してください。", "Elige una imagen."],
  "请开启浏览器硬件加速，或使用支持 WebGL 2 的浏览器。": [
    "Enable hardware acceleration or use a browser with WebGL 2.",
    "WebGL 2 対応のブラウザでハードウェアアクセラレーションを有効にしてください。",
    "Activa la aceleración por hardware o usa un navegador con WebGL 2.",
  ],
  "塑料膜预览。拖动塑形，按住 Shift 抚平，按住 Alt 拖动打光，按住 B 对照原图。": [
    "Film preview. Drag to shape, Shift to smooth, Alt to light, B for original.",
    "フィルムのプレビュー。ドラッグで変形、Shift でならす、Alt で照明、B で元画像。",
    "Vista de película. Arrastra para moldear, Mayús para alisar, Alt para iluminar y B para comparar.",
  ],
};
export function t(key: string): string {
  return lang === "zh" ? key : (copy[key]?.[lang === "en" ? 0 : lang === "ja" ? 1 : 2] ?? key);
}
