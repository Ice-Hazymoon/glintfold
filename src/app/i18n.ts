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
  刷新更新: ["Reload", "再読み込み", "Recargar"],
  稍后: ["Later", "後で", "Más tarde"],
  材质: ["Material", "素材", "Material"],
  随机: ["Shuffle", "ランダム", "Variar"],
  预览模式: ["Preview", "プレビュー", "Vista"],
  纯纹理: ["Film", "素材", "Capa"],
  覆膜: ["Wrap", "包装", "Funda"],
  对比: ["Split", "比較", "Dúo"],
  原图: ["Original", "元画像", "Original"],
  草莓: ["Berries", "いちご", "Fresas"],
  杂志: ["Magazine", "雑誌", "Revista"],
  海报: ["Poster", "ポスター", "Cartel"],
  海鲜: ["Seafood", "魚介", "Marisco"],
  上传: ["Upload", "読み込む", "Subir"],
  画布工具: ["Brush", "ブラシ", "Pincel"],
  拉伸: ["Pull", "引く", "Tirar"],
  扭转: ["Twist", "ねじる", "Girar"],
  压痕: ["Crease", "折り目", "Plegar"],
  压贴: ["Press", "密着", "Presionar"],
  鼓起: ["Lift", "浮かす", "Elevar"],
  抚平: ["Smooth", "ならす", "Alisar"],
  纹理预设: ["Film presets", "質感プリセット", "Acabados"],
  唱片封套: ["Sleeve", "レコード袋", "Funda"],
  拉伸保鲜膜: ["Stretch", "ラップ", "Estirable"],
  揉皱薄膜: ["Crinkle", "しわ", "Arrugada"],
  流动褶纹: ["Flow", "流れ", "Fluida"],
  旋涡薄膜: ["Swirl", "渦", "Remolino"],
  包装袋: ["Packaging", "包装袋", "Envoltorio"],
  膜下虚化: ["Depth blur", "奥行きぼかし", "Desenfoque"],
  表面颗粒: ["Surface grain", "表面の粒子", "Grano superficial"],
  自封袋: ["Zip bag", "ジップ袋", "Bolsa zip"],
  随机纹理: ["Randomize", "ランダム", "Aleatoria"],
  "透明膜 PNG": ["Overlay PNG", "透明膜 PNG", "Solo capa PNG"],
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
  关闭: ["Off", "オフ", "No"],
  局部塑形: ["Brush settings", "ブラシ設定", "Pincel"],
  作用半径: ["Brush radius", "半径", "Radio"],
  塑形笔画: ["Strokes", "ストローク", "Trazos"],
  清除局部修改: ["Clear strokes", "すべて消去", "Borrar trazos"],
  光照与折射: ["Light & refraction", "光と屈折", "Luz y refracción"],
  光源方向: ["Light angle", "光の角度", "Ángulo de luz"],
  光泽度: ["Gloss", "光沢", "Brillo"],
  贴合底图: ["Surface contact", "密着度", "Contacto"],
  折射强度: ["Refraction", "屈折率", "Refracción"],
  反光颜色: ["Highlight color", "反射色", "Color del reflejo"],
  底图: ["Photo", "元画像設定", "Imagen"],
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
  塑料膜预览: ["Film preview", "フィルムのプレビュー", "Vista de película"],
};
export function t(key: string): string {
  return lang === "zh" ? key : (copy[key]?.[lang === "en" ? 0 : lang === "ja" ? 1 : 2] ?? key);
}
