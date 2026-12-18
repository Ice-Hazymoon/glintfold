import { lang } from "./i18n";

// Toolcraft's built-in controls currently supply English DOM copy. Limit
// this adapter to the runtime widgets and portals. Never rewrite user inputs.
const words: Record<string, [string, string, string]> = {
  Settings: ["画布设置", "キャンバス設定", "Lienzo"],
  "Image Export": ["图片导出", "画像の書き出し", "Exportar imagen"],
  Format: ["格式", "形式", "Formato"],
  Resolution: ["分辨率", "解像度", "Resolución"],
  "Import Settings": ["导入设置", "設定を読み込む", "Importar ajustes"],
  "Export Settings": ["导出设置", "設定を保存", "Guardar ajustes"],
  Background: ["背景", "背景", "Fondo"],
  "Infinity canvas": ["无限画布", "無限キャンバス", "Lienzo infinito"],
  "Background color": ["背景颜色", "背景色", "Color de fondo"],
  Workspace: ["工作区", "作業領域", "Espacio de trabajo"],
  Dots: ["点阵", "ドット", "Puntos"],
  Solid: ["纯色", "単色", "Liso"],
  Grid: ["网格", "グリッド", "Cuadrícula"],
  None: ["无", "なし", "Ninguno"],
  Custom: ["自定", "カスタム", "Personalizada"],
  "Aspect ratio": ["宽高比", "縦横比", "Proporción"],
  "Canvas width": ["画布宽度", "幅", "Ancho"],
  "Canvas height": ["画布高度", "高さ", "Alto"],
  "Resolution scale": ["预览倍率上限", "プレビュー倍率", "Escala de vista"],
  "Increases raster canvas backing resolution without changing the visible output size.": [
    "调整预览采样倍率上限，不影响导出尺寸。",
    "書き出しサイズを変えずにプレビュー倍率を調整。",
    "Ajusta la escala de vista sin cambiar el tamaño de exportación.",
  ],
  "Copy PNG": ["复制 PNG", "PNG をコピー", "Copiar PNG"],
  "Export PNG": ["导出 PNG", "PNG を保存", "Exportar PNG"],
  "Export JPG": ["导出 JPG", "JPG を保存", "Exportar JPG"],
  Undo: ["撤销", "元に戻す", "Deshacer"],
  Redo: ["重做", "やり直す", "Rehacer"],
  "Zoom in": ["放大", "拡大", "Acercar"],
  "Zoom out": ["缩小", "縮小", "Alejar"],
  "Center canvas": ["居中并适配画布", "画面に合わせる", "Centrar y ajustar"],
  "Reset controls": ["重置参数", "初期化", "Restablecer"],
  "Collapse controls": ["折叠面板", "パネルを閉じる", "Ocultar panel"],
  "Expand controls": ["展开面板", "パネルを開く", "Mostrar panel"],
  "Light theme": ["浅色模式", "ライトテーマ", "Tema claro"],
  "Dark theme": ["深色模式", "ダークテーマ", "Tema oscuro"],
  "Canvas viewport": ["画布视图", "キャンバス", "Vista del lienzo"],
  "Save State as Default": ["保存为默认设置", "初期設定として保存", "Guardar por defecto"],
  "or drag it onto the canvas": ["也可拖至画布", "またはキャンバスにドロップ", "o arrástrala al lienzo"],
  "Click to upload an image": ["点击上传图片", "クリックで画像を追加", "Pulsa para subir una foto"],
  "Browse image file": ["选择图片", "画像を選択", "Elegir imagen"],
  "Replace image file": ["替换图片", "画像を差し替え", "Reemplazar imagen"],
  "Drop image files": ["拖入图片", "画像をドロップ", "Suelta una imagen"],
  "Remove image": ["移除图片", "画像を削除", "Quitar imagen"],
  Reset: ["重置", "リセット", "Restablecer"],
  Cancel: ["取消", "キャンセル", "Cancelar"],
  Close: ["关闭", "閉じる", "Cerrar"],
  Copy: ["复制", "コピー", "Copiar"],
  "Rotate left": ["左转", "左回転", "Girar a la izquierda"],
  "Rotate right": ["右转", "右回転", "Girar a la derecha"],
  "Flip horizontal": ["水平翻转", "左右反転", "Voltear horizontalmente"],
  "Flip vertical": ["垂直翻转", "上下反転", "Voltear verticalmente"],
  Toggle: ["切换", "切り替え", "Alternar"],
  Collapse: ["收起", "閉じる", "Contraer"],
  Expand: ["展开", "開く", "Expandir"],
  Edit: ["编辑", "編集", "Editar"],
};
const index = lang === "zh" ? 0 : lang === "ja" ? 1 : 2;
function translate(s: string): string {
  if (Object.hasOwn(words, s)) return words[s][index];
  const match = /^(Toggle|Reset|Collapse|Expand|Edit) (.+) (section|value)$/.exec(s);
  if (match) return words[match[1]][index] + " " + translate(match[2]);
  return s;
}
function translateText(node: Node) {
  const text = node.nodeValue?.trim();
  if (
    !text ||
    !node.parentElement ||
    node.parentElement.closest("input,textarea,[contenteditable],script,style,[data-quick]")
  )
    return;
  const result = translate(text);
  if (text !== result) node.nodeValue = node.nodeValue!.replace(text, result);
}
function attributes(el: Element) {
  for (const attr of ["aria-label", "title"]) {
    const s = el.getAttribute(attr);
    if (s && translate(s) !== s) el.setAttribute(attr, translate(s));
  }
}
function visit(node: Node) {
  if (node.nodeType === Node.TEXT_NODE) return translateText(node);
  if (!(node instanceof Element)) return;
  attributes(node);
  node.querySelectorAll("[aria-label],[title]").forEach(attributes);
  const stream = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
  while (stream.nextNode()) translateText(stream.currentNode);
}
export function localizeShell() {
  if (lang === "en") return;
  const observer = new MutationObserver((changes) => {
    for (const change of changes) {
      if (change.type === "attributes") attributes(change.target as Element);
      else if (change.type === "characterData") translateText(change.target);
      else change.addedNodes.forEach(visit);
    }
  });
  visit(document.body);
  observer.observe(document.body, {
    subtree: true,
    childList: true,
    characterData: true,
    attributeFilter: ["aria-label", "title"],
  });
  return () => observer.disconnect();
}
