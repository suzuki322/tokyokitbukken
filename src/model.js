// 物件データの初期値・ヘルパー関数

// 前面道路の方角区分（フォーム・表示の両方で共有）。
export const ROAD_DIRECTIONS = [
  { key: "north", label: "北側" },
  { key: "east", label: "東側" },
  { key: "south", label: "南側" },
  { key: "west", label: "西側" },
];

export function emptyProperty() {
  return {
    name: "",
    propertyType: "土地",
    landNumbers: [""],
    residentialAddress: "",
    mapCoords: "",
    access: "",
    stationText: "",
    walkText: "",
    landUse: "宅地",
    landRight: "所有権",
    landAreaPublic: "",
    landAreaSurveyed: "",
    roads: { north: "", east: "", south: "", west: "" },
    zoning: "",
    buildingCoverage: "",
    floorAreaRatio: "",
    fireProtection: "",
    buildings: [emptyBuilding()],
    price: "",
    annualIncome: "",
    status: "",
    handover: "相談",
    dealType: "",
    contactPerson: "",
    notes: "",
    rentRoll: [emptyRentRow()],
    units: [],
    photos: [],
    route: "",
    purchasePrice: "",
    dealTerms: "",
    otherNotes: "",
    attachments: [],
  };
}

// 地図の座標入力（「35.7468, 139.8613」形式）を { lat, lng } に変換する。
// 空欄・不正な値・日本国外の値は null（＝住所から自動算出）。
export function parseMapCoords(text) {
  const m = String(text || "").match(/(-?\d+(?:\.\d+)?)\s*[,，\s]\s*(-?\d+(?:\.\d+)?)/);
  if (!m) return null;
  const lat = parseFloat(m[1]);
  const lng = parseFloat(m[2]);
  if (!(lat >= 20 && lat <= 46 && lng >= 122 && lng <= 154)) return null;
  return { lat, lng };
}

// 地番の配列を返す。新データは landNumbers（配列）、旧データは landNumber（文字列、
// 「、」区切り）で保存されているため、どちらにも対応する。
export function landNumbersOf(property) {
  if (Array.isArray(property?.landNumbers) && property.landNumbers.length > 0) {
    return property.landNumbers;
  }
  if (property?.landNumber) {
    const split = String(property.landNumber)
      .split(/[、,，]/)
      .map((s) => s.trim())
      .filter(Boolean);
    return split.length > 0 ? split : [""];
  }
  return [""];
}

// 交通（最寄駅・徒歩分数）を { stationText, walkText } に分解する。新データは
// stationText/walkText を個別に持つが、旧データは access（自由記述の1文字列）
// のみのため、その場合は access をまるごと stationText 側に入れて表示・再編集
// できるようにする。
export function accessPartsOf(property) {
  if (property?.stationText !== undefined || property?.walkText !== undefined) {
    return {
      stationText: property.stationText || "",
      walkText: property.walkText || "",
    };
  }
  return { stationText: property?.access || "", walkText: "" };
}

// 地積（公募／実測）を { landAreaPublic, landAreaSurveyed } に分解する。旧データは
// landArea（自由記述の1文字列。末尾に「（実測）」等が付くことが多い）のみのため、
// その場合は実測欄にそのまま入れて表示・再編集できるようにする。
export function landAreaPartsOf(property) {
  if (property?.landAreaPublic !== undefined || property?.landAreaSurveyed !== undefined) {
    return {
      landAreaPublic: property.landAreaPublic || "",
      landAreaSurveyed: property.landAreaSurveyed || "",
    };
  }
  return { landAreaPublic: "", landAreaSurveyed: property?.landArea || "" };
}

// 前面道路を { north, east, south, west } に分解する。旧データは road（自由記述の
// 1文字列）のみのため、その場合は北側欄にそのまま入れて表示・再編集できるように
// する。
export function roadPartsOf(property) {
  if (property?.roads && typeof property.roads === "object") {
    return {
      north: property.roads.north || "",
      east: property.roads.east || "",
      south: property.roads.south || "",
      west: property.roads.west || "",
    };
  }
  if (property?.road) {
    return { north: property.road, east: "", south: "", west: "" };
  }
  return { north: "", east: "", south: "", west: "" };
}

// 建蔽率／容積率を { buildingCoverage, floorAreaRatio } に分解する。旧データは
// buildingCoverage に「80％／300％」のようにまとめて保存していたため、
// floorAreaRatio が未設定ならスラッシュで分割して復元する。
export function coverageRatioPartsOf(property) {
  if (property?.floorAreaRatio) {
    return {
      buildingCoverage: property?.buildingCoverage || "",
      floorAreaRatio: property.floorAreaRatio,
    };
  }
  const combined = property?.buildingCoverage || "";
  const parts = combined.split(/[／/]/);
  if (parts.length >= 2) {
    return { buildingCoverage: parts[0].trim(), floorAreaRatio: parts.slice(1).join("/").trim() };
  }
  return { buildingCoverage: combined, floorAreaRatio: "" };
}

export function emptyBuilding() {
  return {
    houseNumber: "",
    structure: "",
    buildingUse: "",
    totalFloorArea: "",
    builtDate: "",
    permitNumbers: "",
    floors: [{ name: "1F", area: "" }],
  };
}

// 建物概要の配列を返す。新データは buildings（配列）で複数棟を保持するが、旧データは
// houseNumber/structure/...・floors を物件データ直下にフラットな1棟分として持って
// いたため、その場合は1棟分の配列に包んで表示・再編集できるようにする。
export function buildingsOf(property) {
  if (Array.isArray(property?.buildings) && property.buildings.length > 0) {
    return property.buildings.map((b) => ({
      houseNumber: b.houseNumber || "",
      structure: b.structure || "",
      buildingUse: b.buildingUse || "",
      totalFloorArea: b.totalFloorArea || "",
      builtDate: b.builtDate || "",
      permitNumbers: b.permitNumbers || "",
      floors: Array.isArray(b.floors) && b.floors.length > 0 ? b.floors : [{ name: "", area: "" }],
    }));
  }
  const hasLegacyBuilding =
    property?.houseNumber ||
    property?.structure ||
    property?.buildingUse ||
    property?.totalFloorArea ||
    property?.builtDate ||
    property?.permitNumbers ||
    (Array.isArray(property?.floors) && property.floors.length > 0);
  if (hasLegacyBuilding) {
    return [
      {
        houseNumber: property?.houseNumber || "",
        structure: property?.structure || "",
        buildingUse: property?.buildingUse || "",
        totalFloorArea: property?.totalFloorArea || "",
        builtDate: property?.builtDate || "",
        permitNumbers: property?.permitNumbers || "",
        floors:
          Array.isArray(property?.floors) && property.floors.length > 0
            ? property.floors
            : [{ name: "1F", area: "" }],
      },
    ];
  }
  return [emptyBuilding()];
}

export function emptyRentRow() {
  return {
    room: "",
    use: "店舗",
    areaM2: "",
    areaTsubo: "",
    rent: "",
    cam: "",
    deposit: "",
    status: "募集中",
  };
}

// 分譲マンション等の住戸別価格表の1行分。
export function emptyUnitRow() {
  return { floor: "", room: "", type: "", layout: "", area: "", price: "", fee: "" };
}

export function toNumber(v) {
  // 全角数字・カンマ・円記号・注記（税込 等）が混じっていても先頭の数値だけを拾う
  const normalized = String(v ?? "")
    .replace(/[０-９]/g, (d) => "0123456789"[d.charCodeAt(0) - 0xff10])
    .replace(/[^0-9.]/g, "");
  const n = parseFloat(normalized);
  return Number.isFinite(n) ? n : 0;
}

export function yen(v) {
  const n = toNumber(v);
  return "¥" + n.toLocaleString("ja-JP");
}

export function rentRollTotals(rentRoll) {
  const totals = rentRoll.reduce(
    (acc, r) => {
      acc.areaM2 += toNumber(r.areaM2);
      acc.areaTsubo += toNumber(r.areaTsubo);
      acc.rent += toNumber(r.rent);
      acc.cam += toNumber(r.cam);
      acc.deposit += toNumber(r.deposit);
      return acc;
    },
    { areaM2: 0, areaTsubo: 0, rent: 0, cam: 0, deposit: 0 }
  );
  totals.total = totals.rent + totals.cam;
  totals.annual = totals.total * 12;
  return totals;
}

export function surfaceYield(annualRent, price) {
  const p = toNumber(price);
  if (!p) return null;
  return (annualRent / p) * 100;
}

// 住居表示（例：「東京都目黒区緑が丘三丁目1番8号」）から、都道府県名を除いた
// 「区市町村＋丁目」部分（例：「目黒区緑が丘三丁目」）だけを取り出す。
// 「丁目」が含まれない住所の場合は都道府県名を除いた住所全体を返す。
function chomeOf(address) {
  const trimmed = String(address || "").trim();
  if (!trimmed) return "";
  const withoutPrefecture = trimmed.replace(/^.*?[都道府県]/, "");
  const m = withoutPrefecture.match(/^.*?丁目/);
  return m ? m[0] : withoutPrefecture;
}

// PDF保存・印刷時のファイル名（拡張子なし）を組み立てる。
// 「物件概要書_{住居表示の丁目まで}{物件種別}」の形式。
export function pdfFileNameOf(property) {
  const address = property?.residentialAddress || landNumbersOf(property)[0] || "";
  const chome = chomeOf(address);
  const type = String(property?.propertyType || "").trim();
  const base = `物件概要書_${chome}${type}` || "物件概要書";
  // ファイル名に使えない文字は除去しておく
  return base.replace(/[\\/:*?"<>|]/g, "");
}

// 物件写真の最大枚数（A4で見やすい範囲）
export const MAX_PHOTOS = 12;

// 掲載する写真の一覧。photos（順序・キャプション）と attachments（実ファイル）を突き合わせ、
// 実ファイルが存在するものだけを順序どおりに返す。
export function photosOf(property) {
  const attachments = Array.isArray(property?.attachments) ? property.attachments : [];
  const list = Array.isArray(property?.photos) ? property.photos : [];
  const byId = new Map(attachments.map((a) => [a.id, a]));
  return list
    .filter((ph) => ph && byId.has(ph.id))
    .map((ph) => ({ id: ph.id, caption: String(ph.caption || ""), attachment: byId.get(ph.id) }));
}

// ---- 仕入れ値からの坪単価・一種単価 ----
// 「11億円」「4,700万円（税込）」「金500,000,000円」「70,000万円（坪単価159.09万円）」などの
// 表記から、先頭の金額を円単位の数値で取り出す。読めなければ null。
export function parseYen(text) {
  const s = String(text || "")
    .normalize("NFKC")
    .replace(/,/g, "")
    .replace(/\s/g, "");
  // 「1億4600万円」「11億円」「4700万円」
  const m = s.match(/(\d+(?:\.\d+)?)億(?:(\d+(?:\.\d+)?)万)?|(\d+(?:\.\d+)?)万|(\d+(?:\.\d+)?)円/);
  if (!m) return null;
  if (m[1]) return parseFloat(m[1]) * 1e8 + (m[2] ? parseFloat(m[2]) * 1e4 : 0);
  if (m[3]) return parseFloat(m[3]) * 1e4;
  if (m[4]) return parseFloat(m[4]);
  return null;
}

// 面積の表記（「222.87㎡（67.41坪）」「約2,000㎡」「440.00坪」）から坪数を取り出す。
// 坪の記載があればそれを、無ければ㎡×0.3025で換算する。
export function parseTsubo(text) {
  const s = String(text || "")
    .normalize("NFKC")
    .replace(/,/g, "");
  const t = s.match(/(\d+(?:\.\d+)?)坪/);
  if (t) return parseFloat(t[1]);
  const m = s.match(/(\d+(?:\.\d+)?)\s*(?:㎡|m2|平米|m²)/);
  if (m) return parseFloat(m[1]) * 0.3025;
  return null;
}

// 容積率の表記（「300％」「242.40％（加重平均）」）から割合（3.0 等）を取り出す。
export function parseRatio(text) {
  const m = String(text || "")
    .normalize("NFKC")
    .match(/(\d+(?:\.\d+)?)\s*%/);
  return m ? parseFloat(m[1]) / 100 : null;
}

// 仕入れ値から坪単価（÷土地坪数）と一種単価（÷土地坪数×容積率）を計算する。
// 土地面積は実測を優先し、無ければ公簿を使う。計算できない値は null。
export function purchaseUnitPrices(property) {
  const yen = parseYen(property?.purchasePrice);
  const { landAreaPublic, landAreaSurveyed } = landAreaPartsOf(property);
  const tsubo = parseTsubo(landAreaSurveyed) ?? parseTsubo(landAreaPublic);
  const ratio = parseRatio(property?.floorAreaRatio) ?? parseRatio(coverageRatioPartsOf(property).floorAreaRatio);
  const perTsubo = yen && tsubo ? yen / tsubo : null;
  const isshu = yen && tsubo && ratio ? yen / (tsubo * ratio) : null;
  return { yen, tsubo, ratio, perTsubo, isshu };
}

// 「159.09万円」のように万円単位・小数2桁で表示する
export function manYen(v) {
  if (v === null || v === undefined || !Number.isFinite(v)) return "";
  return (v / 1e4).toLocaleString("ja-JP", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + "万円";
}
