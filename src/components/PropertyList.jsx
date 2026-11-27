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
