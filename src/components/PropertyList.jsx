import { useState } from "react";
import { Plus, Pencil, Eye, Trash2, Mail } from "lucide-react";

// 一覧のフィルタ。「要確認」はメールから自動取込され、まだ確認していない物件。
const FILTERS = [
  { key: "all", label: "すべて" },
  { key: "pending", label: "要確認（メール取込）" },
  { key: "registered", label: "登録済み" },
];

function matches(filter, p) {
  if (filter === "pending") return p.intakeStatus === "pending";
  if (filter === "registered") return p.intakeStatus !== "pending";
  return true;
}

// ---- 一覧の「仕入れ値・坪単価・一種単価」 ----
// 仕入れ値（自由記述）が「3億円」「54,700万円」のように金額で始まる場合だけ円に直す。
// 「売出15億円中盤」「坪150,000円」など、先頭が金額でないものは誤読を避けるため計算しない。
const TSUBO_PER_M2 = 0.3025;
const toNum = (s) => parseFloat(String(s).replace(/,/g, ""));

function parseYen(text) {
  const s = String(text || "").trim();
  let m = s.match(/^(\d[\d,]*(?:\.\d+)?)億円?(?:(\d[\d,]*(?:\.\d+)?)万円?)?/);
  if (m) return toNum(m[1]) * 1e8 + (m[2] ? toNum(m[2]) * 1e4 : 0);
  m = s.match(/^(\d[\d,]*(?:\.\d+)?)万円/);
  if (m) return toNum(m[1]) * 1e4;
  m = s.match(/^(\d[\d,]*)円/);
  if (m) return toNum(m[1]);
  return null;
}

// 面積の文字列から坪数を取り出す（「坪」表記を優先、なければ㎡×0.3025）
function parseTsubo(text) {
  const s = String(text || "");
  let m = s.match(/(\d[\d,]*(?:\.\d+)?)\s*坪/);
  if (m) return toNum(m[1]);
  m = s.match(/(\d[\d,]*(?:\.\d+)?)\s*(?:㎡|m2|m²)/);
  if (m) return toNum(m[1]) * TSUBO_PER_M2;
  return null;
}

function landTsuboOf(p) {
  return parseTsubo(p.landAreaSurveyed) || parseTsubo(p.landAreaPublic) || null;
}

// 坪単価＝仕入れ値÷土地坪数
function tsuboUnitOf(p) {
  const yen = parseYen(p.purchasePrice);
  const tsubo = landTsuboOf(p);
  return yen && tsubo ? yen / tsubo : null;
}

// 一種単価＝仕入れ値÷（土地坪数×容積率）
function ichiUnitOf(p) {
  const yen = parseYen(p.purchasePrice);
  const tsubo = landTsuboOf(p);
  const far = parseFloat(String(p.floorAreaRatio || "").replace(/[^\d.]/g, ""));
  return yen && tsubo && far > 0 ? yen / (tsubo * (far / 100)) : null;
}

function fmtUnit(v) {
  if (!v) return "-";
  if (v >= 100000) return (v / 10000).toLocaleString("ja-JP", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + "万円";
  return Math.round(v).toLocaleString("ja-JP") + "円";
}

export default function PropertyList({ properties, loading, onNew, onOpen, onEdit, onDelete }) {
  const pendingCount = properties.filter((p) => p.intakeStatus === "pending").length;
  // 未選択のうちは、確認待ちがあれば「要確認」を、なければ「すべて」を表示する
  const [chosen, setFilter] = useState(null);
  const filter = chosen ?? (pendingCount > 0 ? "pending" : "all");

  if (loading) return <p>読み込み中...</p>;

  if (!properties.length) {
    return (
      <div className="empty-state">
        <p>まだ物件が登録されていません。</p>
        <button className="btn" onClick={onNew}>
          <Plus size={16} /> 新規物件を作成
        </button>
      </div>
    );
  }

  const shown = properties.filter((p) => matches(filter, p));

  return (
    <div>
      <div className="form-actions" style={{ marginBottom: 12 }}>
        <button className="btn" onClick={onNew}>
          <Plus size={16} /> 新規物件を作成
        </button>
      </div>

      <div className="list-filters">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            className={"filter-chip" + (filter === f.key ? " active" : "")}
            onClick={() => setFilter(f.key)}
          >
            {f.label}
            {f.key === "pending" && pendingCount > 0 && <span className="count">{pendingCount}</span>}
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <p style={{ color: "var(--muted)" }}>
          {filter === "pending" ? "確認待ちの物件はありません。" : "該当する物件はありません。"}
        </p>
      ) : (
        <table className="list-table">
          <thead>
            <tr>
              <th>物件名</th>
              <th>所在</th>
              <th>価格</th>
              <th>仕入れ値</th>
              <th title="仕入れ値÷土地坪数（当方計算値）">坪単価</th>
              <th title="仕入れ値÷（土地坪数×容積率）（当方計算値）">一種単価</th>
              <th>現況</th>
              <th>更新日</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((p) => (
              <tr key={p.id} className={p.intakeStatus === "pending" ? "row-pending" : undefined}>
                <td>
                  {p.intakeStatus === "pending" && <span className="badge pending">要確認</span>}
                  {p.name || "(無題)"}
                  {p.sourceFrom && (
                    <div className="sub-text">
                      <Mail size={11} style={{ verticalAlign: "-1px", marginRight: 3 }} />
                      {p.sourceFrom}
                    </div>
                  )}
                </td>
                <td>{p.landNumber || p.residentialAddress || "-"}</td>
                <td>{p.price || "-"}</td>
                <td style={{ maxWidth: 220, fontSize: 12 }}>{p.purchasePrice || "-"}</td>
                <td>{fmtUnit(tsuboUnitOf(p))}</td>
                <td>{fmtUnit(ichiUnitOf(p))}</td>
                <td>{p.status || "-"}</td>
                <td>{p.updatedAt ? new Date(p.updatedAt).toLocaleString("ja-JP") : "-"}</td>
                <td className="row-actions">
                  <button className="btn secondary" onClick={() => onOpen(p.id)}>
                    <Eye size={14} /> 表示
                  </button>
                  <button className="btn secondary" onClick={() => onEdit(p.id)}>
                    <Pencil size={14} /> 編集
                  </button>
                  <button className="btn danger" onClick={() => onDelete(p)}>
                    <Trash2 size={14} /> 削除
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
