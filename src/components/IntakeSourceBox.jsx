import { CheckCircle2, ExternalLink, Mail } from "lucide-react";

// メールから自動取込された物件の「取込元」表示。印刷・PDFには出さない（no-print）。
// intakeStatus が "pending" のときは「確認済みにする」ボタンを出す。
export default function IntakeSourceBox({ property, onConfirm, confirming }) {
  const s = property?.source;
  if (!s) return null;
  const pending = property.intakeStatus === "pending";
  const received = s.receivedAt ? new Date(s.receivedAt).toLocaleString("ja-JP") : "";

  return (
    <div className={"intake-box no-print" + (pending ? " pending" : "")}>
      <div className="intake-head">
        <Mail size={15} style={{ verticalAlign: "-3px", marginRight: 6 }} />
        {pending ? "メールから自動取込（要確認）" : "メールから取込（確認済み）"}
      </div>
      <div className="intake-body">
        <div>
          <span className="k">送信元</span>
          {s.fromName ? `${s.fromName}（${s.from}）` : s.from || "-"}
        </div>
        <div>
          <span className="k">件名</span>
          {s.subject || "-"}
        </div>
        {received && (
          <div>
            <span className="k">受信</span>
            {received}
          </div>
        )}
        {s.note && (
          <div>
            <span className="k">取込メモ</span>
            {s.note}
          </div>
        )}
      </div>
      <div className="intake-actions">
        {s.url && (
          <a className="btn secondary" href={s.url} target="_blank" rel="noreferrer">
            <ExternalLink size={14} /> 元のメールを開く
          </a>
        )}
        {pending && onConfirm && (
          <button className="btn" onClick={onConfirm} disabled={confirming}>
            <CheckCircle2 size={14} /> {confirming ? "更新中..." : "内容を確認した（本登録）"}
          </button>
        )}
      </div>
      {pending && (
        <div className="intake-hint">
          自動で読み取った内容です。間違いがあれば「編集」で直してから本登録してください。
        </div>
      )}
    </div>
  );
}
