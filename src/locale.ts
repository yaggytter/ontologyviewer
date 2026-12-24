export type Locale = "auto" | "en" | "ja";

export interface Messages {
  schemaView: string;
  triplesView: string;
  triplesModeLabel: string;
  triplesExplore: string;
  triplesExploreHint: string;
  triplesAll: string;
  triplesAllHint: string;
  schemaStatements: string;
  schemaStatementsHint: string;
  explorationBack: string;
  explorationBackHint: string;
  explorationChooseRoot: string;
  explorationStartTitle: string;
  explorationStartHint: string;
  explorationFilterPlaceholder: string;
  explorationCandidates: string;
  explorationNoCandidates: string;
  explorationConnectionCount: string;
  explorationConnectionsTitle: string;
  explorationSelectHint: string;
  explorationExpand: string;
  explorationMakeRoot: string;
  explorationTypes: string;
  explorationValues: string;
  explorationOutgoing: string;
  explorationIncoming: string;
  explorationGroup: string;
  explorationShowMore: string;
  explorationStatus: string;
  explorationCanvas: string;
  searchPlaceholder: string;
  searchPlaceholderTriples: string;
  noResults: string;
  openIri: string;
  openIriLabel: string;
  properties: string;
  instances: string;
  relations: string;
  entities: string;
  triples: string;
  legend: string;
  inspector: string;
  statistics: string;
  zoomIn: string;
  zoomOut: string;
  resetZoom: string;
  fitToScreen: string;
  exportPng: string;
  layout: string;
  close: string;
  parseError: string;
  emptyOntology: string;
  description: string;
  type: string;
  domain: string;
  range: string;
  colorGroup: string;
  declared: string;
  inferred: string;
}

const EN: Messages = {
  schemaView: "Schema",
  triplesView: "Triples",
  triplesModeLabel: "How to draw the triples",
  triplesExplore: "Explore",
  triplesExploreHint: "Start from one element and expand what it connects to.",
  triplesAll: "All",
  triplesAllHint: "Draw every triple at once.",
  schemaStatements: "Schema statements",
  schemaStatementsHint: "Also draw rdfs:domain, rdfs:range, rdfs:subClassOf and rdfs:subPropertyOf edges. The Schema view shows them as classes and relations.",
  explorationBack: "Back",
  explorationBackHint: "Undo the last step (Backspace or Alt+←)",
  explorationChooseRoot: "Choose start",
  explorationStartTitle: "Where do you want to start?",
  explorationStartHint: "Pick an element. The diagram shows it and what is one edge away. Click a node, or select it and press Enter, to expand it.",
  explorationFilterPlaceholder: "Filter by name",
  explorationCandidates: "Most connected",
  explorationNoCandidates: "No elements match.",
  explorationConnectionCount: "{0} connections",
  explorationConnectionsTitle: "Connections",
  explorationSelectHint: "Select a node to see its types, values and connections.",
  explorationExpand: "Expand (+{0})",
  explorationMakeRoot: "Start from here",
  explorationTypes: "Types",
  explorationValues: "Values",
  explorationOutgoing: "Points to",
  explorationIncoming: "Pointed at by",
  explorationGroup: "+{0} more: {1}",
  explorationShowMore: "Show {0} more",
  explorationStatus: "Explore: {0} of {1} elements",
  explorationCanvas: "Triples diagram. Press Enter to expand the selected node, Backspace to go back.",
  searchPlaceholder: "Search classes, relations, properties…",
  searchPlaceholderTriples: "Search classes, relations, elements…",
  noResults: "No results",
  openIri: "Open",
  openIriLabel: "Open {0} in a new tab",
  properties: "properties",
  instances: "instances",
  relations: "Relations",
  entities: "Entities",
  triples: "Triples",
  legend: "Legend",
  inspector: "Inspector",
  statistics: "Statistics",
  zoomIn: "Zoom in",
  zoomOut: "Zoom out",
  resetZoom: "Reset zoom",
  fitToScreen: "Fit to screen",
  exportPng: "Export PNG",
  layout: "Layout",
  close: "Close",
  parseError: "Parse error at line {line}, column {col}: {msg}",
  emptyOntology: "No classes or concepts found in this document.",
  description: "Description",
  type: "Type",
  domain: "Domain",
  range: "Range",
  colorGroup: "Color group {index} of {count} ({size} members)",
  declared: "Declared",
  inferred: "Inferred",
};

const JA: Messages = {
  schemaView: "スキーマ",
  triplesView: "トリプル",
  triplesModeLabel: "トリプルの表示",
  triplesExplore: "探索",
  triplesExploreHint: "1つの要素から始めて、つながる先を広げていきます。",
  triplesAll: "すべて",
  triplesAllHint: "すべてのトリプルを一度に描きます。",
  schemaStatements: "スキーマの文",
  schemaStatementsHint: "rdfs:domain、rdfs:range、rdfs:subClassOf、rdfs:subPropertyOf の辺も描きます。スキーマビューでは、これらをクラスと関係として表示します。",
  explorationBack: "戻る",
  explorationBackHint: "直前の操作を取り消します（Backspace または Alt+←）",
  explorationChooseRoot: "起点を選ぶ",
  explorationStartTitle: "どこから見ますか",
  explorationStartHint: "要素を選んでください。その要素と、辺1本でつながる要素を描きます。ノードをクリックするか、選んで Enter を押すと、その先を広げます。",
  explorationFilterPlaceholder: "名前で絞り込む",
  explorationCandidates: "つながりの多い要素",
  explorationNoCandidates: "一致する要素はありません。",
  explorationConnectionCount: "つながり {0}",
  explorationConnectionsTitle: "つながり",
  explorationSelectHint: "ノードを選ぶと、型、値、つながりを表示します。",
  explorationExpand: "広げる（+{0}）",
  explorationMakeRoot: "ここを起点にする",
  explorationTypes: "型",
  explorationValues: "値",
  explorationOutgoing: "指す先",
  explorationIncoming: "指される元",
  explorationGroup: "ほか {0} 件: {1}",
  explorationShowMore: "ほか {0} 件を表示",
  explorationStatus: "探索: {1} 要素のうち {0}",
  explorationCanvas: "トリプルの図。Enter で選んだノードを広げ、Backspace で戻ります。",
  searchPlaceholder: "クラス・関係・プロパティを検索…",
  searchPlaceholderTriples: "クラス・関係・要素を検索…",
  noResults: "結果なし",
  openIri: "開く",
  openIriLabel: "{0}を新しいタブで開く",
  properties: "プロパティ",
  instances: "インスタンス",
  relations: "関係",
  entities: "エンティティ",
  triples: "トリプル",
  legend: "凡例",
  inspector: "インスペクター",
  statistics: "統計",
  zoomIn: "拡大",
  zoomOut: "縮小",
  resetZoom: "ズームリセット",
  fitToScreen: "画面にフィット",
  exportPng: "PNG書き出し",
  layout: "レイアウト",
  close: "閉じる",
  parseError: "{line}行目、{col}列目にエラー: {msg}",
  emptyOntology: "このドキュメントにクラスやコンセプトが見つかりません。",
  description: "説明",
  type: "型",
  domain: "ドメイン",
  range: "レンジ",
  colorGroup: "カラーグループ {index}/{count}（{size}メンバー）",
  declared: "宣言済み",
  inferred: "推論済み",
};

export function resolveLocale(locale: Locale): "en" | "ja" {
  if (locale === "en" || locale === "ja") return locale;
  if (typeof navigator !== "undefined") {
    const lang = navigator.language.toLowerCase();
    if (lang.startsWith("ja")) return "ja";
  }
  return "en";
}

export function getMessages(locale: Locale): Messages {
  return resolveLocale(locale) === "ja" ? JA : EN;
}
